import { NextResponse } from "next/server";
import { canViewEpisode } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import {
  getCampaignById,
  getEpisodeById,
  queryEpisodeMessages,
} from "@/lib/repository";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  const { id } = await context.params;

  const episode = getEpisodeById(id);
  if (!episode) {
    return NextResponse.json({ error: "에피소드를 찾을 수 없습니다." }, { status: 404 });
  }

  const campaign = getCampaignById(episode.campaignId);
  if (!campaign) {
    return NextResponse.json({ error: "캠페인을 찾을 수 없습니다." }, { status: 404 });
  }

  if (
    !canViewEpisode(
      campaign.id,
      campaign.visibility,
      episode.id,
      episode.visibility,
      user,
      { directAccess: true }
    )
  ) {
    return NextResponse.json({ error: "열람 권한이 없습니다." }, { status: 403 });
  }

  const url = new URL(request.url);
  const offset = Number(url.searchParams.get("offset") || "0");
  const limit = Number(url.searchParams.get("limit") || "250");
  const channel = url.searchParams.get("channel") || undefined;
  const speaker = url.searchParams.get("speaker") || undefined;
  const msgType = url.searchParams.get("msgType") || undefined;
  const hideWhispers = url.searchParams.get("hideWhispers") === "true";
  const q = url.searchParams.get("q") || undefined;

  const result = queryEpisodeMessages(id, {
    offset: Number.isNaN(offset) ? 0 : offset,
    limit: Number.isNaN(limit) ? 250 : limit,
    channel,
    speaker,
    msgType,
    hideWhispers,
    q,
  });

  return NextResponse.json(result);
}
