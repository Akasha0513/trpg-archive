import { NextResponse } from "next/server";
import { cacheExternalImage } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";
import { getEpisodeById, updateSpeakerAppearance } from "@/lib/repository";

export async function PATCH(
  request: Request,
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

  const body = (await request.json()) as {
    speaker?: string;
    avatarUrl?: string | null;
    speakerColor?: string | null;
    applyToCampaign?: boolean;
  };

  if (!body.speaker?.trim()) {
    return NextResponse.json({ error: "화자 이름을 지정하세요." }, { status: 400 });
  }

  let resolvedAvatar = body.avatarUrl;
  let cachedLocal = false;

  if (typeof resolvedAvatar === "string") {
    const trimmed = resolvedAvatar.trim();
    if (!trimmed) {
      resolvedAvatar = null;
    } else if (/^https?:\/\//i.test(trimmed)) {
      const cached = await cacheExternalImage(trimmed);
      if (cached.localUrl) {
        resolvedAvatar = cached.localUrl;
        cachedLocal = true;
      } else {
        resolvedAvatar = trimmed;
      }
    } else {
      resolvedAvatar = trimmed;
    }
  }

  const result = updateSpeakerAppearance({
    episodeId: id,
    speaker: body.speaker.trim(),
    avatarUrl: resolvedAvatar,
    speakerColor: body.speakerColor,
    applyToCampaign: Boolean(body.applyToCampaign),
  });

  const updated = getEpisodeById(id);
  return NextResponse.json({
    ...result,
    cachedLocal,
    avatarUrl: resolvedAvatar ?? null,
    speakers: updated?.speakers ?? [],
  });
}
