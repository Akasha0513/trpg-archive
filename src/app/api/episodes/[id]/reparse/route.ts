import { NextResponse } from "next/server";
import { cacheImagesInMessages } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";
import { extractMetadataFromMessages, parseTrpgHtmlLog } from "@/lib/parsers";
import {
  getEpisodeById,
  getEpisodeRawHtml,
  replaceEpisodeMessages,
} from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const { id } = await context.params;
  const ep = getEpisodeById(id);
  if (!ep) {
    return NextResponse.json({ error: "에피소드를 찾을 수 없습니다." }, { status: 404 });
  }

  const rawHtml = getEpisodeRawHtml(id);
  if (!rawHtml) {
    return NextResponse.json(
      { error: "저장된 원본 HTML 파일이 없어 재파싱할 수 없습니다. (분할된 에피소드 등)" },
      { status: 400 }
    );
  }

  const parsed = parseTrpgHtmlLog(rawHtml);
  const imageStats = await cacheImagesInMessages(parsed.messages, {
    downloadExternal: true,
  });
  const meta = extractMetadataFromMessages(parsed.messages);

  const updated = replaceEpisodeMessages({
    episodeId: id,
    sourceFormat: parsed.format,
    messages: parsed.messages,
    channels: meta.channels,
    speakers: meta.speakers,
    bookmarks: meta.bookmarks,
  });

  return NextResponse.json({
    episode: updated,
    messageCount: parsed.messages.length,
    imageStats,
  });
}
