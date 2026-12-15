import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  canViewCampaign,
  canViewEpisode,
  resolveEffectiveVisibility,
} from "./access";
import { getRawDir } from "./assets";
import { getDb, withTransaction } from "./db";
import { extractMetadataFromMessages } from "./parsers";
import type {
  AccessEntry,
  AuthUser,
  BookmarkItem,
  CampaignRecord,
  CampaignVisibility,
  EpisodeRecord,
  EpisodeVisibility,
  LogSourceFormat,
  MessageRecord,
  MessageType,
  ParsedMessage,
  SpeakerSummary,
} from "./types";

export function makeId(prefix = ""): string {
  const rand = crypto.randomBytes(8).toString("hex");
  return prefix ? `${prefix}_${rand}` : rand;
}

export function makeRawFilename(campaignSlug: string, episodeSlug: string): string {
  const safe = `${campaignSlug}__${episodeSlug}`
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_")
    .slice(0, 140);
  return `${safe || makeId("ep")}.html`;
}

export function slugify(input: string, fallback = "item"): string {
  const normalized = input
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized.slice(0, 64) || `${fallback}-${crypto.randomBytes(3).toString("hex")}`;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface RawCampaignRow {
  id: string;
  slug: string;
  title: string;
  system: string | null;
  period: string | null;
  played_character: string | null;
  description: string | null;
  cover_image: string | null;
  tags_json: string;
  visibility: CampaignVisibility;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface RawEpisodeRow {
  id: string;
  campaign_id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  episode_order: number;
  played_at: string | null;
  source_format: LogSourceFormat;
  visibility: EpisodeVisibility;
  message_count: number;
  channels_json: string;
  speakers_json: string;
  bookmarks_json: string;
  raw_file_path: string | null;
  created_at: string;
  updated_at: string;
}

function mapCampaignRow(row: RawCampaignRow): CampaignRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    system: row.system,
    period: row.period ?? null,
    playedCharacter: row.played_character ?? null,
    description: row.description,
    coverImage: row.cover_image,
    tags: safeJsonParse<string[]>(row.tags_json, []),
    visibility: row.visibility,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEpisodeRow(
  row: RawEpisodeRow,
  campaignVisibility?: CampaignVisibility
): EpisodeRecord {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    episodeOrder: row.episode_order,
    playedAt: row.played_at,
    sourceFormat: row.source_format,
    visibility: row.visibility,
    effectiveVisibility: campaignVisibility
      ? resolveEffectiveVisibility(campaignVisibility, row.visibility)
      : undefined,
    messageCount: row.message_count,
    channels: safeJsonParse<string[]>(row.channels_json, []),
    speakers: safeJsonParse<SpeakerSummary[]>(row.speakers_json, []),
    bookmarks: safeJsonParse<BookmarkItem[]>(row.bookmarks_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getCampaignAccessList(campaignId: string): AccessEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT discord_id, note FROM campaign_access WHERE campaign_id = ? ORDER BY discord_id ASC"
    )
    .all(campaignId) as { discord_id: string; note: string | null }[];
  return rows.map((r) => ({ discordId: r.discord_id, note: r.note }));
}

export function getEpisodeAccessList(episodeId: string): AccessEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT discord_id, note FROM episode_access WHERE episode_id = ? ORDER BY discord_id ASC"
    )
    .all(episodeId) as { discord_id: string; note: string | null }[];
  return rows.map((r) => ({ discordId: r.discord_id, note: r.note }));
}

export function listVisibleCampaigns(user: AuthUser | null): CampaignRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM campaigns ORDER BY sort_order ASC, updated_at DESC"
    )
    .all() as unknown as RawCampaignRow[];

  const result: CampaignRecord[] = [];
  for (const row of rows) {
    if (!canViewCampaign(row.id, row.visibility, user, { directAccess: false })) {
      continue;
    }

    const episodes = db
      .prepare("SELECT id, visibility, message_count FROM episodes WHERE campaign_id = ?")
      .all(row.id) as { id: string; visibility: EpisodeVisibility; message_count: number }[];

    let visibleEpisodeCount = 0;
    let totalMessages = 0;
    for (const ep of episodes) {
      if (
        canViewEpisode(row.id, row.visibility, ep.id, ep.visibility, user, {
          directAccess: false,
        })
      ) {
        visibleEpisodeCount++;
        totalMessages += ep.message_count;
      }
    }

    const mapped = mapCampaignRow(row);
    mapped.episodeCount = visibleEpisodeCount;
    mapped.totalMessages = totalMessages;
    if (user?.isAdmin) {
      mapped.allowedUsers = getCampaignAccessList(row.id);
    }
    result.push(mapped);
  }

  return result;
}

export function getCampaignBySlug(
  slug: string,
  user: AuthUser | null,
  options?: { directAccess?: boolean }
): { campaign: CampaignRecord; episodes: EpisodeRecord[] } | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM campaigns WHERE slug = ?")
    .get(slug) as unknown as RawCampaignRow | undefined;

  if (!row) return null;
  if (!canViewCampaign(row.id, row.visibility, user, { directAccess: options?.directAccess ?? true })) {
    return null;
  }

  const epRows = db
    .prepare(
      "SELECT * FROM episodes WHERE campaign_id = ? ORDER BY episode_order ASC, created_at ASC"
    )
    .all(row.id) as unknown as RawEpisodeRow[];

  const episodes: EpisodeRecord[] = [];
  for (const ep of epRows) {
    if (
      canViewEpisode(row.id, row.visibility, ep.id, ep.visibility, user, {
        directAccess: false,
      })
    ) {
      const mappedEp = mapEpisodeRow(ep, row.visibility);
      if (user?.isAdmin) {
        mappedEp.allowedUsers = getEpisodeAccessList(ep.id);
      }
      episodes.push(mappedEp);
    }
  }

  const campaign = mapCampaignRow(row);
  campaign.episodeCount = episodes.length;
  campaign.totalMessages = episodes.reduce((acc, ep) => acc + ep.messageCount, 0);
  if (user?.isAdmin) {
    campaign.allowedUsers = getCampaignAccessList(row.id);
  }

  return { campaign, episodes };
}

export function getCampaignById(id: string): CampaignRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM campaigns WHERE id = ?")
    .get(id) as unknown as RawCampaignRow | undefined;
  if (!row) return null;
  const mapped = mapCampaignRow(row);
  mapped.allowedUsers = getCampaignAccessList(row.id);
  return mapped;
}

function ensureUniqueCampaignSlug(baseSlug: string, excludeId?: string): string {
  const db = getDb();
  let candidate = baseSlug;
  let n = 2;
  while (true) {
    const existing = db
      .prepare("SELECT id FROM campaigns WHERE slug = ?")
      .get(candidate) as { id: string } | undefined;
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${baseSlug}-${n++}`;
  }
}

function ensureUniqueEpisodeSlug(
  campaignId: string,
  baseSlug: string,
  excludeId?: string
): string {
  const db = getDb();
  let candidate = baseSlug;
  let n = 2;
  while (true) {
    const existing = db
      .prepare("SELECT id FROM episodes WHERE campaign_id = ? AND slug = ?")
      .get(campaignId, candidate) as { id: string } | undefined;
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${baseSlug}-${n++}`;
  }
}

export function createCampaign(input: {
  title: string;
  slug?: string;
  system?: string | null;
  period?: string | null;
  playedCharacter?: string | null;
  description?: string | null;
  coverImage?: string | null;
  tags?: string[];
  visibility?: CampaignVisibility;
  sortOrder?: number;
  allowedUsers?: AccessEntry[];
}): CampaignRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const id = makeId("cmp");
  const slug = ensureUniqueCampaignSlug(slugify(input.slug || input.title, "campaign"));

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO campaigns (
        id, slug, title, system, period, played_character, description, cover_image, tags_json,
        visibility, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      slug,
      input.title.trim(),
      input.system?.trim() || null,
      input.period?.trim() || null,
      input.playedCharacter?.trim() || null,
      input.description?.trim() || null,
      input.coverImage?.trim() || null,
      JSON.stringify(input.tags || []),
      input.visibility || "private",
      input.sortOrder ?? 0,
      now,
      now
    );

    if (input.allowedUsers && input.allowedUsers.length > 0) {
      const stmt = db.prepare(
        "INSERT OR REPLACE INTO campaign_access (campaign_id, discord_id, note) VALUES (?, ?, ?)"
      );
      for (const entry of input.allowedUsers) {
        const cleanId = entry.discordId.trim();
        if (cleanId) stmt.run(id, cleanId, entry.note?.trim() || null);
      }
    }
  });

  return getCampaignById(id)!;
}

export function updateCampaign(
  id: string,
  input: {
    title?: string;
    slug?: string;
    system?: string | null;
    period?: string | null;
    playedCharacter?: string | null;
    description?: string | null;
    coverImage?: string | null;
    tags?: string[];
    visibility?: CampaignVisibility;
    sortOrder?: number;
    allowedUsers?: AccessEntry[];
  }
): CampaignRecord | null {
  const db = getDb();
  const current = getCampaignById(id);
  if (!current) return null;

  const now = new Date().toISOString();
  const nextSlug =
    input.slug !== undefined
      ? ensureUniqueCampaignSlug(slugify(input.slug, "campaign"), id)
      : current.slug;

  withTransaction(db, () => {
    db.prepare(
      `UPDATE campaigns SET
        slug = ?,
        title = ?,
        system = ?,
        period = ?,
        played_character = ?,
        description = ?,
        cover_image = ?,
        tags_json = ?,
        visibility = ?,
        sort_order = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      nextSlug,
      input.title !== undefined ? input.title.trim() : current.title,
      input.system !== undefined ? input.system?.trim() || null : current.system,
      input.period !== undefined ? input.period?.trim() || null : current.period,
      input.playedCharacter !== undefined
        ? input.playedCharacter?.trim() || null
        : current.playedCharacter,
      input.description !== undefined
        ? input.description?.trim() || null
        : current.description,
      input.coverImage !== undefined
        ? input.coverImage?.trim() || null
        : current.coverImage,
      JSON.stringify(input.tags !== undefined ? input.tags : current.tags),
      input.visibility !== undefined ? input.visibility : current.visibility,
      input.sortOrder !== undefined ? input.sortOrder : current.sortOrder,
      now,
      id
    );

    if (input.allowedUsers !== undefined) {
      db.prepare("DELETE FROM campaign_access WHERE campaign_id = ?").run(id);
      const stmt = db.prepare(
        "INSERT OR REPLACE INTO campaign_access (campaign_id, discord_id, note) VALUES (?, ?, ?)"
      );
      for (const entry of input.allowedUsers) {
        const cleanId = entry.discordId.trim();
        if (cleanId) stmt.run(id, cleanId, entry.note?.trim() || null);
      }
    }
  });

  return getCampaignById(id);
}

export function deleteCampaign(id: string): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM campaigns WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function getEpisodeById(id: string): EpisodeRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM episodes WHERE id = ?")
    .get(id) as unknown as RawEpisodeRow | undefined;
  if (!row) return null;
  const cmp = db
    .prepare("SELECT visibility FROM campaigns WHERE id = ?")
    .get(row.campaign_id) as { visibility: CampaignVisibility } | undefined;
  const mapped = mapEpisodeRow(row, cmp?.visibility);
  mapped.allowedUsers = getEpisodeAccessList(row.id);
  return mapped;
}

export function getEpisodeBySlugs(
  campaignSlug: string,
  episodeSlug: string,
  user: AuthUser | null
): {
  campaign: CampaignRecord;
  episode: EpisodeRecord;
  prevEpisode: { slug: string; title: string } | null;
  nextEpisode: { slug: string; title: string } | null;
  seriesEpisodes: {
    slug: string;
    title: string;
    playedAt: string | null;
    messageCount: number;
  }[];
} | null {
  const db = getDb();
  const cmpRow = db
    .prepare("SELECT * FROM campaigns WHERE slug = ?")
    .get(campaignSlug) as unknown as RawCampaignRow | undefined;
  if (!cmpRow) return null;

  const epRow = db
    .prepare("SELECT * FROM episodes WHERE campaign_id = ? AND slug = ?")
    .get(cmpRow.id, episodeSlug) as unknown as RawEpisodeRow | undefined;
  if (!epRow) return null;

  if (
    !canViewEpisode(
      cmpRow.id,
      cmpRow.visibility,
      epRow.id,
      epRow.visibility,
      user,
      { directAccess: true }
    )
  ) {
    return null;
  }

  // Gather visible sibling episodes for series sidebar & prev/next navigation
  const siblings = db
    .prepare(
      "SELECT id, slug, title, played_at, message_count, visibility FROM episodes WHERE campaign_id = ? ORDER BY episode_order ASC, created_at ASC"
    )
    .all(cmpRow.id) as {
    id: string;
    slug: string;
    title: string;
    played_at: string | null;
    message_count: number;
    visibility: EpisodeVisibility;
  }[];

  const visibleSiblings = siblings.filter(
    (s) =>
      s.id === epRow.id ||
      canViewEpisode(cmpRow.id, cmpRow.visibility, s.id, s.visibility, user, {
        directAccess: false,
      })
  );
  const idx = visibleSiblings.findIndex((s) => s.id === epRow.id);
  const prevEpisode =
    idx > 0
      ? { slug: visibleSiblings[idx - 1].slug, title: visibleSiblings[idx - 1].title }
      : null;
  const nextEpisode =
    idx >= 0 && idx < visibleSiblings.length - 1
      ? { slug: visibleSiblings[idx + 1].slug, title: visibleSiblings[idx + 1].title }
      : null;

  const seriesEpisodes = visibleSiblings.map((s) => ({
    slug: s.slug,
    title: s.title,
    playedAt: s.played_at,
    messageCount: Number(s.message_count),
  }));

  const campaign = mapCampaignRow(cmpRow);
  const episode = mapEpisodeRow(epRow, cmpRow.visibility);
  if (user?.isAdmin) {
    campaign.allowedUsers = getCampaignAccessList(cmpRow.id);
    episode.allowedUsers = getEpisodeAccessList(epRow.id);
  }

  return { campaign, episode, prevEpisode, nextEpisode, seriesEpisodes };
}

export function createEpisodeWithMessages(input: {
  campaignId: string;
  title: string;
  subtitle?: string | null;
  slug?: string;
  episodeOrder?: number;
  playedAt?: string | null;
  sourceFormat: LogSourceFormat;
  visibility?: EpisodeVisibility;
  allowedUsers?: AccessEntry[];
  messages: ParsedMessage[];
  channels: string[];
  speakers: SpeakerSummary[];
  bookmarks: BookmarkItem[];
  rawHtml?: string;
}): EpisodeRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const id = makeId("ep");
  const slug = ensureUniqueEpisodeSlug(
    input.campaignId,
    slugify(input.slug || input.title, "episode")
  );

  let episodeOrder = input.episodeOrder;
  if (episodeOrder === undefined) {
    const maxRow = db
      .prepare(
        "SELECT COALESCE(MAX(episode_order), -1) AS max_order FROM episodes WHERE campaign_id = ?"
      )
      .get(input.campaignId) as { max_order: number };
    episodeOrder = Number(maxRow.max_order) + 1;
  }

  let rawFilePath: string | null = null;
  if (input.rawHtml) {
    const cmp = getCampaignById(input.campaignId);
    const filename = makeRawFilename(cmp?.slug || input.campaignId, slug);
    fs.writeFileSync(path.join(getRawDir(), filename), input.rawHtml, "utf8");
    rawFilePath = filename;
  }

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO episodes (
        id, campaign_id, slug, title, subtitle, episode_order, played_at,
        source_format, visibility, message_count, channels_json, speakers_json,
        bookmarks_json, raw_file_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.campaignId,
      slug,
      input.title.trim(),
      input.subtitle?.trim() || null,
      episodeOrder!,
      input.playedAt?.trim() || null,
      input.sourceFormat,
      input.visibility || "inherit",
      input.messages.length,
      JSON.stringify(input.channels),
      JSON.stringify(input.speakers),
      JSON.stringify(input.bookmarks),
      rawFilePath,
      now,
      now
    );

    if (input.allowedUsers && input.allowedUsers.length > 0) {
      const accessStmt = db.prepare(
        "INSERT OR REPLACE INTO episode_access (episode_id, discord_id, note) VALUES (?, ?, ?)"
      );
      for (const entry of input.allowedUsers) {
        const cleanId = entry.discordId.trim();
        if (cleanId) accessStmt.run(id, cleanId, entry.note?.trim() || null);
      }
    }

    const msgStmt = db.prepare(
      `INSERT INTO messages (
        episode_id, seq, source_msg_id, msg_type, channel, speaker,
        user_name, speaker_color, avatar_url, timestamp, content_html, content_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (let i = 0; i < input.messages.length; i++) {
      const m = input.messages[i];
      msgStmt.run(
        id,
        i,
        m.sourceMsgId,
        m.msgType,
        m.channel || "main",
        m.speaker || "",
        m.userName,
        m.speakerColor,
        m.avatarUrl,
        m.timestamp,
        m.contentHtml,
        m.contentText
      );
    }

    db.prepare("UPDATE campaigns SET updated_at = ? WHERE id = ?").run(
      now,
      input.campaignId
    );
  });

  return getEpisodeById(id)!;
}

export function updateEpisode(
  id: string,
  input: {
    title?: string;
    subtitle?: string | null;
    slug?: string;
    episodeOrder?: number;
    playedAt?: string | null;
    visibility?: EpisodeVisibility;
    allowedUsers?: AccessEntry[];
  }
): EpisodeRecord | null {
  const db = getDb();
  const current = getEpisodeById(id);
  if (!current) return null;

  const now = new Date().toISOString();
  const nextSlug =
    input.slug !== undefined
      ? ensureUniqueEpisodeSlug(current.campaignId, slugify(input.slug, "episode"), id)
      : current.slug;

  const rawRow = db
    .prepare("SELECT raw_file_path FROM episodes WHERE id = ?")
    .get(id) as { raw_file_path: string | null } | undefined;
  let nextRawFilePath = rawRow?.raw_file_path ?? null;

  if (nextSlug !== current.slug && nextRawFilePath) {
    const cmp = getCampaignById(current.campaignId);
    const candidateName = makeRawFilename(cmp?.slug || current.campaignId, nextSlug);
    const oldPath = path.join(getRawDir(), path.basename(nextRawFilePath));
    const newPath = path.join(getRawDir(), candidateName);
    try {
      if (fs.existsSync(oldPath) && oldPath !== newPath) {
        fs.renameSync(oldPath, newPath);
      }
      nextRawFilePath = candidateName;
    } catch {
      // keep existing path if rename fails
    }
  }

  withTransaction(db, () => {
    db.prepare(
      `UPDATE episodes SET
        slug = ?,
        title = ?,
        subtitle = ?,
        episode_order = ?,
        played_at = ?,
        visibility = ?,
        raw_file_path = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      nextSlug,
      input.title !== undefined ? input.title.trim() : current.title,
      input.subtitle !== undefined ? input.subtitle?.trim() || null : current.subtitle,
      input.episodeOrder !== undefined ? input.episodeOrder : current.episodeOrder,
      input.playedAt !== undefined ? input.playedAt?.trim() || null : current.playedAt,
      input.visibility !== undefined ? input.visibility : current.visibility,
      nextRawFilePath,
      now,
      id
    );

    if (input.allowedUsers !== undefined) {
      db.prepare("DELETE FROM episode_access WHERE episode_id = ?").run(id);
      const stmt = db.prepare(
        "INSERT OR REPLACE INTO episode_access (episode_id, discord_id, note) VALUES (?, ?, ?)"
      );
      for (const entry of input.allowedUsers) {
        const cleanId = entry.discordId.trim();
        if (cleanId) stmt.run(id, cleanId, entry.note?.trim() || null);
      }
    }

    db.prepare("UPDATE campaigns SET updated_at = ? WHERE id = ?").run(
      now,
      current.campaignId
    );
  });

  return getEpisodeById(id);
}

export function syncCampaignEpisodeSlugsAndFiles(campaignId: string): {
  campaignSlug: string;
  updatedCount: number;
  renamedFiles: number;
} {
  const db = getDb();
  const cmp = getCampaignById(campaignId);
  if (!cmp) {
    throw new Error("캠페인을 찾을 수 없습니다.");
  }

  const now = new Date().toISOString();
  const nextCampaignSlug = ensureUniqueCampaignSlug(
    slugify(cmp.title, "campaign"),
    cmp.id
  );

  const epRows = db
    .prepare(
      "SELECT id, title, slug, raw_file_path FROM episodes WHERE campaign_id = ? ORDER BY episode_order ASC, created_at ASC"
    )
    .all(campaignId) as {
    id: string;
    title: string;
    slug: string;
    raw_file_path: string | null;
  }[];

  let updatedCount = 0;
  let renamedFiles = 0;
  const usedSlugs = new Set<string>();

  withTransaction(db, () => {
    if (nextCampaignSlug !== cmp.slug) {
      db.prepare("UPDATE campaigns SET slug = ?, updated_at = ? WHERE id = ?").run(
        nextCampaignSlug,
        now,
        cmp.id
      );
    }

    // Temporarily move slugs to unique placeholders so swaps never collide
    for (const ep of epRows) {
      db.prepare("UPDATE episodes SET slug = ? WHERE id = ?").run(
        `__tmp_${ep.id}`,
        ep.id
      );
    }

    for (const ep of epRows) {
      const base = slugify(ep.title, "episode");
      let candidate = base;
      let n = 2;
      while (usedSlugs.has(candidate)) {
        candidate = `${base}-${n++}`;
      }
      usedSlugs.add(candidate);

      let nextRawPath = ep.raw_file_path;
      if (ep.raw_file_path) {
        const targetName = makeRawFilename(nextCampaignSlug, candidate);
        const oldPath = path.join(getRawDir(), path.basename(ep.raw_file_path));
        const newPath = path.join(getRawDir(), targetName);
        try {
          if (fs.existsSync(oldPath) && oldPath !== newPath) {
            fs.renameSync(oldPath, newPath);
            renamedFiles++;
          }
          nextRawPath = targetName;
        } catch {
          // keep old filename if rename fails
        }
      }

      db.prepare(
        "UPDATE episodes SET slug = ?, raw_file_path = ?, updated_at = ? WHERE id = ?"
      ).run(candidate, nextRawPath, now, ep.id);

      if (candidate !== ep.slug || nextRawPath !== ep.raw_file_path) {
        updatedCount++;
      }
    }
  });

  return { campaignSlug: nextCampaignSlug, updatedCount, renamedFiles };
}

export function getEpisodeRawHtml(episodeId: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT raw_file_path FROM episodes WHERE id = ?")
    .get(episodeId) as { raw_file_path: string | null } | undefined;
  if (!row?.raw_file_path) return null;
  const fullPath = path.join(getRawDir(), path.basename(row.raw_file_path));
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, "utf8");
}

export function replaceEpisodeMessages(input: {
  episodeId: string;
  sourceFormat: LogSourceFormat;
  messages: ParsedMessage[];
  channels: string[];
  speakers: SpeakerSummary[];
  bookmarks: BookmarkItem[];
}): EpisodeRecord | null {
  const db = getDb();
  const current = getEpisodeById(input.episodeId);
  if (!current) return null;

  const now = new Date().toISOString();

  withTransaction(db, () => {
    db.prepare("DELETE FROM messages WHERE episode_id = ?").run(input.episodeId);

    const msgStmt = db.prepare(
      `INSERT INTO messages (
        episode_id, seq, source_msg_id, msg_type, channel, speaker,
        user_name, speaker_color, avatar_url, timestamp, content_html, content_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (let i = 0; i < input.messages.length; i++) {
      const m = input.messages[i];
      msgStmt.run(
        input.episodeId,
        i,
        m.sourceMsgId,
        m.msgType,
        m.channel || "main",
        m.speaker || "",
        m.userName,
        m.speakerColor,
        m.avatarUrl,
        m.timestamp,
        m.contentHtml,
        m.contentText
      );
    }

    db.prepare(
      `UPDATE episodes SET
        source_format = ?,
        message_count = ?,
        channels_json = ?,
        speakers_json = ?,
        bookmarks_json = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      input.sourceFormat,
      input.messages.length,
      JSON.stringify(input.channels),
      JSON.stringify(input.speakers),
      JSON.stringify(input.bookmarks),
      now,
      input.episodeId
    );
  });

  return getEpisodeById(input.episodeId);
}

export function deleteEpisode(id: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT raw_file_path FROM episodes WHERE id = ?")
    .get(id) as { raw_file_path: string | null } | undefined;
  if (!row) return false;

  const res = db.prepare("DELETE FROM episodes WHERE id = ?").run(id);
  if (row.raw_file_path) {
    const rawPath = path.join(getRawDir(), path.basename(row.raw_file_path));
    try {
      if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
    } catch {
      // ignore cleanup error
    }
  }
  return Number(res.changes) > 0;
}

interface RawMessageRow {
  id: number;
  episode_id: string;
  seq: number;
  source_msg_id: string | null;
  msg_type: MessageType;
  channel: string;
  speaker: string;
  user_name: string | null;
  speaker_color: string | null;
  avatar_url: string | null;
  timestamp: string | null;
  content_html: string;
  content_text: string;
}

function mapMessageRow(row: RawMessageRow): MessageRecord {
  return {
    id: row.id,
    episodeId: row.episode_id,
    seq: row.seq,
    sourceMsgId: row.source_msg_id,
    msgType: row.msg_type,
    channel: row.channel,
    speaker: row.speaker,
    userName: row.user_name,
    speakerColor: row.speaker_color,
    avatarUrl: row.avatar_url,
    timestamp: row.timestamp,
    contentHtml: row.content_html,
    contentText: row.content_text,
  };
}

function escapeFtsTrigramQuery(q: string): string {
  return `"${q.replace(/"/g, '""')}"`;
}

export function queryEpisodeMessages(
  episodeId: string,
  options: {
    offset?: number;
    limit?: number;
    channel?: string;
    speaker?: string;
    msgType?: string;
    hideWhispers?: boolean;
    q?: string;
  }
): { total: number; messages: MessageRecord[] } {
  const db = getDb();
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);
  const offset = Math.max(options.offset ?? 0, 0);

  const where: string[] = ["m.episode_id = ?"];
  const params: (string | number)[] = [episodeId];
  let fromClause = "FROM messages m";

  if (options.channel && options.channel !== "all") {
    where.push("m.channel = ?");
    params.push(options.channel);
  }
  if (options.speaker && options.speaker !== "all") {
    where.push("m.speaker = ?");
    params.push(options.speaker);
  }
  if (options.msgType && options.msgType !== "all") {
    where.push("m.msg_type = ?");
    params.push(options.msgType);
  }
  if (options.hideWhispers) {
    where.push("m.msg_type != 'whisper'");
  }

  const query = options.q?.trim();
  if (query) {
    if (query.length >= 3) {
      fromClause = "FROM messages m JOIN messages_fts fts ON fts.rowid = m.id";
      where.push("messages_fts MATCH ?");
      params.push(escapeFtsTrigramQuery(query));
    } else {
      where.push("(m.content_text LIKE ? OR m.speaker LIKE ?)");
      const like = `%${query}%`;
      params.push(like, like);
    }
  }

  const whereSql = where.join(" AND ");
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt ${fromClause} WHERE ${whereSql}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT m.* ${fromClause} WHERE ${whereSql} ORDER BY m.seq ASC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as unknown as RawMessageRow[];

  return {
    total: Number(countRow.cnt),
    messages: rows.map(mapMessageRow),
  };
}

export function refreshEpisodeSpeakers(episodeId: string): SpeakerSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        speaker,
        COUNT(*) AS cnt,
        MAX(speaker_color) AS color,
        MAX(avatar_url) AS avatar_url
      FROM messages
      WHERE episode_id = ? AND speaker != ''
      GROUP BY speaker
      ORDER BY cnt DESC`
    )
    .all(episodeId) as {
    speaker: string;
    cnt: number;
    color: string | null;
    avatar_url: string | null;
  }[];

  const speakers: SpeakerSummary[] = rows.map((r) => ({
    name: r.speaker,
    count: Number(r.cnt),
    color: r.color,
    avatarUrl: r.avatar_url,
  }));

  db.prepare("UPDATE episodes SET speakers_json = ?, updated_at = ? WHERE id = ?").run(
    JSON.stringify(speakers),
    new Date().toISOString(),
    episodeId
  );

  return speakers;
}

export function updateSpeakerAppearance(input: {
  episodeId: string;
  speaker: string;
  avatarUrl?: string | null;
  speakerColor?: string | null;
  applyToCampaign?: boolean;
}): { updatedMessages: number; affectedEpisodes: number } {
  const db = getDb();
  const ep = getEpisodeById(input.episodeId);
  if (!ep) return { updatedMessages: 0, affectedEpisodes: 0 };

  const targetEpisodeIds = input.applyToCampaign
    ? (
        db
          .prepare("SELECT id FROM episodes WHERE campaign_id = ?")
          .all(ep.campaignId) as { id: string }[]
      ).map((r) => r.id)
    : [ep.id];

  let updatedMessages = 0;

  withTransaction(db, () => {
    for (const eid of targetEpisodeIds) {
      if (input.avatarUrl !== undefined && input.speakerColor !== undefined) {
        const res = db
          .prepare(
            "UPDATE messages SET avatar_url = ?, speaker_color = ? WHERE episode_id = ? AND speaker = ?"
          )
          .run(input.avatarUrl, input.speakerColor, eid, input.speaker);
        updatedMessages += Number(res.changes);
      } else if (input.avatarUrl !== undefined) {
        const res = db
          .prepare(
            "UPDATE messages SET avatar_url = ? WHERE episode_id = ? AND speaker = ?"
          )
          .run(input.avatarUrl, eid, input.speaker);
        updatedMessages += Number(res.changes);
      } else if (input.speakerColor !== undefined) {
        const res = db
          .prepare(
            "UPDATE messages SET speaker_color = ? WHERE episode_id = ? AND speaker = ?"
          )
          .run(input.speakerColor, eid, input.speaker);
        updatedMessages += Number(res.changes);
      }
      refreshEpisodeSpeakers(eid);
    }
  });

  return { updatedMessages, affectedEpisodes: targetEpisodeIds.length };
}

function isDividerMessage(msg: RawMessageRow | undefined): boolean {
  if (!msg) return false;
  const t = msg.content_text.trim();
  return t.length >= 3 && /^[─━—\-=~*·•═_]+$/.test(t);
}

export function splitEpisodeIntoParts(input: {
  episodeId: string;
  segments: { title: string; startSeq: number; endSeq: number }[];
  deleteOriginal?: boolean;
  autoFixDividers?: boolean;
}): EpisodeRecord[] {
  const db = getDb();
  const source = getEpisodeById(input.episodeId);
  if (!source) {
    throw new Error("원본 에피소드를 찾을 수 없습니다.");
  }

  const allMessages = db
    .prepare("SELECT * FROM messages WHERE episode_id = ? ORDER BY seq ASC")
    .all(input.episodeId) as unknown as RawMessageRow[];

  if (allMessages.length === 0) {
    throw new Error("분할할 메시지가 없습니다.");
  }

  const autoFixDividers = input.autoFixDividers !== false;
  const bySeq = new Map<number, RawMessageRow>();
  for (const m of allMessages) bySeq.set(m.seq, m);

  // Clone segments so we can cleanly adjust multi-divider boundaries (e.g. Title Call blocks)
  const adjustedSegments = input.segments.map((s) => ({ ...s }));
  if (autoFixDividers) {
    for (let i = 1; i < adjustedSegments.length; i++) {
      const seg = adjustedSegments[i];
      const prevSeg = adjustedSegments[i - 1];
      // If startSeq is right after 2+ consecutive dividers (e.g. Title Call + 3 dividers before Day 1),
      // shift the last divider to open the new episode while previous episode keeps its closing dividers.
      if (
        !isDividerMessage(bySeq.get(seg.startSeq)) &&
        isDividerMessage(bySeq.get(seg.startSeq - 1)) &&
        isDividerMessage(bySeq.get(seg.startSeq - 2))
      ) {
        const shiftedStart = seg.startSeq - 1;
        if (prevSeg.endSeq >= shiftedStart) {
          prevSeg.endSeq = shiftedStart - 1;
        }
        seg.startSeq = shiftedStart;
      }
    }
  }

  const created: EpisodeRecord[] = [];
  const baseOrder = source.episodeOrder;

  for (let i = 0; i < adjustedSegments.length; i++) {
    const seg = adjustedSegments[i];
    const slice = allMessages.filter(
      (m) => m.seq >= seg.startSeq && m.seq <= seg.endSeq
    );
    if (slice.length === 0) continue;

    if (autoFixDividers) {
      // If episode starts with a framed desc header (e.g. "2일차 낮 개시" followed by "─────")
      // without a leading divider, prepend a copy of that divider so top & bottom are cleanly framed.
      if (
        slice.length >= 2 &&
        !isDividerMessage(slice[0]) &&
        slice[0].msg_type === "desc" &&
        isDividerMessage(slice[1])
      ) {
        slice.unshift({ ...slice[1] });
      }

      // If episode ends with a framed desc footer (e.g. "─────" followed by "Interlude, Out.")
      // without a trailing divider, append a copy of that divider.
      if (
        slice.length >= 2 &&
        !isDividerMessage(slice[slice.length - 1]) &&
        slice[slice.length - 1].msg_type === "desc" &&
        isDividerMessage(slice[slice.length - 2])
      ) {
        slice.push({ ...slice[slice.length - 2] });
      }
    }

    const reindexed: ParsedMessage[] = slice.map((m, idx) => ({
      seq: idx,
      sourceMsgId: m.source_msg_id,
      msgType: m.msg_type,
      channel: m.channel,
      speaker: m.speaker,
      userName: m.user_name,
      speakerColor: m.speaker_color,
      avatarUrl: m.avatar_url,
      timestamp: m.timestamp,
      contentHtml: m.content_html,
      contentText: m.content_text,
    }));

    const meta = extractMetadataFromMessages(reindexed);
    const ep = createEpisodeWithMessages({
      campaignId: source.campaignId,
      title: seg.title.trim() || `${source.title} (${i + 1})`,
      episodeOrder: baseOrder + i + (input.deleteOriginal ? 0 : 1),
      playedAt: source.playedAt,
      sourceFormat: source.sourceFormat,
      visibility: source.visibility,
      allowedUsers: source.allowedUsers,
      messages: reindexed,
      channels: meta.channels,
      speakers: meta.speakers,
      bookmarks: meta.bookmarks,
    });
    created.push(ep);
  }

  if (input.deleteOriginal && created.length > 0) {
    deleteEpisode(source.id);
  }

  return created;
}

export interface GlobalSearchHit {
  messageId: number;
  seq: number;
  speaker: string;
  contentText: string;
  episodeId: string;
  episodeSlug: string;
  episodeTitle: string;
  campaignId: string;
  campaignSlug: string;
  campaignTitle: string;
}

export function searchArchiveMessages(
  user: AuthUser | null,
  query: string,
  options?: { campaignSlug?: string; limit?: number }
): GlobalSearchHit[] {
  const cleanQ = query.trim();
  if (!cleanQ) return [];

  const db = getDb();
  const limit = Math.min(Math.max(options?.limit ?? 60, 1), 150);

  // Determine which episode IDs the user is allowed to search
  const epRows = db
    .prepare(
      `SELECT e.id, e.slug AS ep_slug, e.title AS ep_title, e.visibility AS ep_vis,
              c.id AS cmp_id, c.slug AS cmp_slug, c.title AS cmp_title, c.visibility AS cmp_vis
       FROM episodes e
       JOIN campaigns c ON c.id = e.campaign_id
       ${options?.campaignSlug ? "WHERE c.slug = ?" : ""}`
    )
    .all(...(options?.campaignSlug ? [options.campaignSlug] : [])) as {
    id: string;
    ep_slug: string;
    ep_title: string;
    ep_vis: EpisodeVisibility;
    cmp_id: string;
    cmp_slug: string;
    cmp_title: string;
    cmp_vis: CampaignVisibility;
  }[];

  const allowedMap = new Map<
    string,
    {
      epSlug: string;
      epTitle: string;
      cmpId: string;
      cmpSlug: string;
      cmpTitle: string;
    }
  >();

  for (const r of epRows) {
    if (
      canViewCampaign(r.cmp_id, r.cmp_vis, user, { directAccess: false }) &&
      canViewEpisode(r.cmp_id, r.cmp_vis, r.id, r.ep_vis, user, {
        directAccess: false,
      })
    ) {
      allowedMap.set(r.id, {
        epSlug: r.ep_slug,
        epTitle: r.ep_title,
        cmpId: r.cmp_id,
        cmpSlug: r.cmp_slug,
        cmpTitle: r.cmp_title,
      });
    }
  }

  const allowedIds = Array.from(allowedMap.keys());
  if (allowedIds.length === 0) return [];

  const placeholders = allowedIds.map(() => "?").join(",");

  let rows: {
    id: number;
    episode_id: string;
    seq: number;
    speaker: string;
    content_text: string;
  }[];

  if (cleanQ.length >= 3) {
    rows = db
      .prepare(
        `SELECT m.id, m.episode_id, m.seq, m.speaker, m.content_text
         FROM messages m
         JOIN messages_fts fts ON fts.rowid = m.id
         WHERE m.episode_id IN (${placeholders}) AND messages_fts MATCH ?
         ORDER BY m.id DESC
         LIMIT ?`
      )
      .all(...allowedIds, escapeFtsTrigramQuery(cleanQ), limit) as typeof rows;
  } else {
    const like = `%${cleanQ}%`;
    rows = db
      .prepare(
        `SELECT m.id, m.episode_id, m.seq, m.speaker, m.content_text
         FROM messages m
         WHERE m.episode_id IN (${placeholders}) AND (m.content_text LIKE ? OR m.speaker LIKE ?)
         ORDER BY m.id DESC
         LIMIT ?`
      )
      .all(...allowedIds, like, like, limit) as typeof rows;
  }

  return rows.map((r) => {
    const meta = allowedMap.get(r.episode_id)!;
    return {
      messageId: r.id,
      seq: r.seq,
      speaker: r.speaker,
      contentText: r.content_text,
      episodeId: r.episode_id,
      episodeSlug: meta.epSlug,
      episodeTitle: meta.epTitle,
      campaignId: meta.cmpId,
      campaignSlug: meta.cmpSlug,
      campaignTitle: meta.cmpTitle,
    };
  });
}

export function upsertUser(input: {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO users (discord_id, username, global_name, avatar, last_login_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET
       username = excluded.username,
       global_name = excluded.global_name,
       avatar = excluded.avatar,
       last_login_at = excluded.last_login_at`
  ).run(
    input.discordId,
    input.username,
    input.globalName,
    input.avatar,
    new Date().toISOString()
  );
}

export function listKnownUsers(): {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  lastLoginAt: string;
}[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM users ORDER BY last_login_at DESC LIMIT 200")
    .all() as {
    discord_id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
    last_login_at: string;
  }[];
  return rows.map((r) => ({
    discordId: r.discord_id,
    username: r.username,
    globalName: r.global_name,
    avatar: r.avatar,
    lastLoginAt: r.last_login_at,
  }));
}
