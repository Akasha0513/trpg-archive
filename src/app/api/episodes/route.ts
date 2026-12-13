import path from "node:path";
import { NextResponse } from "next/server";
import { cacheImagesInMessages } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";
import { extractMetadataFromMessages, parseTrpgHtmlLog } from "@/lib/parsers";
import {
  createEpisodeWithMessages,
  getCampaignById,
} from "@/lib/repository";
import type {
  AccessEntry,
  EpisodeVisibility,
  LogSourceFormat,
} from "@/lib/types";

const VALID_VISIBILITIES = new Set<EpisodeVisibility>([
  "inherit",
  "public",
  "unlisted",
  "restricted",
  "private",
]);

const VALID_FORMATS = new Set<LogSourceFormat>([
  "roll20",
  "foundry",
  "ccfolia_raw",
  "ccfolia_post",
  "generic",
]);

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const formData = await request.formData();
  const campaignId = String(formData.get("campaignId") || "").trim();
  const file = formData.get("file");

  if (!campaignId) {
    return NextResponse.json({ error: "캠페인을 선택하세요." }, { status: 400 });
  }

  const campaign = getCampaignById(campaignId);
  if (!campaign) {
    return NextResponse.json({ error: "캠페인을 찾을 수 없습니다." }, { status: 404 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "HTML 로그 파일을 첨부하세요." }, { status: 400 });
  }

  const ext = path.extname(file.name).toLowerCase();
  if (ext !== ".html" && ext !== ".htm") {
    return NextResponse.json(
      { error: "HTML 로그 파일(.html, .htm)만 업로드할 수 있습니다." },
      { status: 400 }
    );
  }

  const html = await file.text();
  if (!html.trim()) {
    return NextResponse.json({ error: "빈 HTML 파일입니다." }, { status: 400 });
  }

  const forcedFormatRaw = String(formData.get("format") || "").trim() as LogSourceFormat;
  const forcedFormat = VALID_FORMATS.has(forcedFormatRaw) ? forcedFormatRaw : undefined;

  const parsed = parseTrpgHtmlLog(html, forcedFormat);
  if (parsed.messages.length === 0) {
    return NextResponse.json(
      {
        error:
          "HTML에서 파싱된 메시지가 없습니다. 지원 형식(Roll20, Foundry, 코코포리아)인지 확인하세요.",
      },
      { status: 400 }
    );
  }

  // 기본적으로 외부 이미지 및 data URL 아바타를 로컬 스토리지에 자동 저장합니다.
  const cacheImagesParam = formData.get("cacheImages");
  const downloadExternal = cacheImagesParam === null ? true : String(cacheImagesParam) !== "false";

  const imageStats = await cacheImagesInMessages(parsed.messages, {
    downloadExternal,
  });

  // 이미지 경로 치환 후 speakers 메타데이터 재계산
  const refreshedMeta = extractMetadataFromMessages(parsed.messages);

  const fileBaseName = path
    .basename(file.name, ext)
    .replace(/\s*\[[^\]]*(?:로그|메인|main|all|잡담)[^\]]*\]\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  const titleInput = String(formData.get("title") || "").trim();
  const title = titleInput || fileBaseName || parsed.detectedTitle || "새 세션 로그";
  const subtitle = String(formData.get("subtitle") || "").trim() || null;
  const playedAt = String(formData.get("playedAt") || "").trim() || null;
  const orderRaw = String(formData.get("episodeOrder") || "").trim();
  const episodeOrder = orderRaw !== "" && !Number.isNaN(Number(orderRaw)) ? Number(orderRaw) : undefined;

  const visRaw = String(formData.get("visibility") || "inherit").trim() as EpisodeVisibility;
  const visibility = VALID_VISIBILITIES.has(visRaw) ? visRaw : "inherit";

  let allowedUsers: AccessEntry[] = [];
  const allowedRaw = String(formData.get("allowedUsers") || "").trim();
  if (allowedRaw) {
    try {
      const parsedUsers = JSON.parse(allowedRaw) as AccessEntry[];
      if (Array.isArray(parsedUsers)) allowedUsers = parsedUsers;
    } catch {
      // ignore invalid JSON
    }
  }

  const episode = createEpisodeWithMessages({
    campaignId,
    title,
    subtitle,
    episodeOrder,
    playedAt,
    sourceFormat: parsed.format,
    visibility,
    allowedUsers,
    messages: parsed.messages,
    channels: refreshedMeta.channels,
    speakers: refreshedMeta.speakers,
    bookmarks: refreshedMeta.bookmarks,
    rawHtml: html,
  });

  return NextResponse.json(
    {
      episode,
      detectedFormat: parsed.format,
      messageCount: parsed.messages.length,
      imageStats,
    },
    { status: 201 }
  );
}
