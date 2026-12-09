import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDataDir } from "./config";

declare global {
  // eslint-disable-next-line no-var
  var __trpgArchiveDb: DatabaseSync | undefined;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      discord_id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      global_name TEXT,
      avatar TEXT,
      last_login_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS asset_cache (
      source_url TEXT PRIMARY KEY,
      local_filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      system TEXT,
      description TEXT,
      cover_image TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL DEFAULT 'private',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaign_access (
      campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL,
      note TEXT,
      PRIMARY KEY (campaign_id, discord_id)
    );

    CREATE TABLE IF NOT EXISTS episodes (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT,
      episode_order INTEGER NOT NULL DEFAULT 0,
      played_at TEXT,
      source_format TEXT NOT NULL DEFAULT 'generic',
      visibility TEXT NOT NULL DEFAULT 'inherit',
      message_count INTEGER NOT NULL DEFAULT 0,
      channels_json TEXT NOT NULL DEFAULT '[]',
      speakers_json TEXT NOT NULL DEFAULT '[]',
      bookmarks_json TEXT NOT NULL DEFAULT '[]',
      raw_file_path TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(campaign_id, slug)
    );

    CREATE TABLE IF NOT EXISTS episode_access (
      episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL,
      note TEXT,
      PRIMARY KEY (episode_id, discord_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      source_msg_id TEXT,
      msg_type TEXT NOT NULL DEFAULT 'general',
      channel TEXT NOT NULL DEFAULT 'main',
      speaker TEXT NOT NULL DEFAULT '',
      user_name TEXT,
      speaker_color TEXT,
      avatar_url TEXT,
      timestamp TEXT,
      content_html TEXT NOT NULL,
      content_text TEXT NOT NULL,
      UNIQUE(episode_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_episodes_campaign_order
      ON episodes(campaign_id, episode_order, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_episode_seq
      ON messages(episode_id, seq);
    CREATE INDEX IF NOT EXISTS idx_messages_episode_speaker
      ON messages(episode_id, speaker);
    CREATE INDEX IF NOT EXISTS idx_messages_episode_channel
      ON messages(episode_id, channel);

    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      content_text,
      speaker,
      content='messages',
      content_rowid='id',
      tokenize='trigram'
    );

    CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, content_text, speaker)
      VALUES (new.id, new.content_text, new.speaker);
    END;

    CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, content_text, speaker)
      VALUES ('delete', old.id, old.content_text, old.speaker);
    END;

    CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, content_text, speaker)
      VALUES ('delete', old.id, old.content_text, old.speaker);
      INSERT INTO messages_fts(rowid, content_text, speaker)
      VALUES (new.id, new.content_text, new.speaker);
    END;
  `);

  // Safe incremental schema migrations for existing SQLite databases
  const campaignCols = db
    .prepare("PRAGMA table_info(campaigns)")
    .all() as { name: string }[];
  if (!campaignCols.some((c) => c.name === "period")) {
    db.exec("ALTER TABLE campaigns ADD COLUMN period TEXT");
  }
  if (!campaignCols.some((c) => c.name === "played_character")) {
    db.exec("ALTER TABLE campaigns ADD COLUMN played_character TEXT");
  }

  // Normalize any existing speaker names that contain HTML pretty-print newlines/multi-spaces
  const dirtySpeakers = db
    .prepare(
      `SELECT DISTINCT episode_id, speaker FROM messages
       WHERE speaker LIKE '%' || char(10) || '%'
          OR speaker LIKE '%' || char(13) || '%'
          OR speaker LIKE '%' || char(9) || '%'
          OR speaker LIKE '%  %'`
    )
    .all() as { episode_id: string; speaker: string }[];

  if (dirtySpeakers.length > 0) {
    const affectedEpisodeIds = new Set<string>();
    const updateMsg = db.prepare(
      "UPDATE messages SET speaker = ? WHERE episode_id = ? AND speaker = ?"
    );
    db.exec("BEGIN");
    try {
      for (const row of dirtySpeakers) {
        const cleaned = row.speaker
          .replace(/[\r\n\t\u00a0]+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim();
        if (cleaned !== row.speaker) {
          updateMsg.run(cleaned, row.episode_id, row.speaker);
          affectedEpisodeIds.add(row.episode_id);
        }
      }
      const speakerQuery = db.prepare(
        `SELECT speaker, COUNT(*) AS cnt, MAX(speaker_color) AS color, MAX(avatar_url) AS avatar_url
         FROM messages
         WHERE episode_id = ? AND speaker != ''
         GROUP BY speaker
         ORDER BY cnt DESC`
      );
      const updateEp = db.prepare(
        "UPDATE episodes SET speakers_json = ? WHERE id = ?"
      );
      for (const eid of affectedEpisodeIds) {
        const rows = speakerQuery.all(eid) as {
          speaker: string;
          cnt: number;
          color: string | null;
          avatar_url: string | null;
        }[];
        const summary = rows.map((r) => ({
          name: r.speaker,
          count: Number(r.cnt),
          color: r.color,
          avatarUrl: r.avatar_url,
        }));
        updateEp.run(JSON.stringify(summary), eid);
      }
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      throw err;
    }
  }
}

export function getDb(): DatabaseSync {
  if (!globalThis.__trpgArchiveDb) {
    const dataDir = getDataDir();
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(path.join(dataDir, "assets"), { recursive: true });
    fs.mkdirSync(path.join(dataDir, "raw"), { recursive: true });

    const dbPath = path.join(dataDir, "archive.db");
    const db = new DatabaseSync(dbPath);
    initSchema(db);
    globalThis.__trpgArchiveDb = db;
  }
  return globalThis.__trpgArchiveDb;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}
