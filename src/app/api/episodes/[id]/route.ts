import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  deleteEpisode,
  getEpisodeById,
  updateEpisode,
} from "@/lib/repository";
import type { AccessEntry, EpisodeVisibility } from "@/lib/types";

const VALID_VISIBILITIES = new Set<EpisodeVisibility>([
  "inherit",
  "public",
  "unlisted",
  "restricted",
  "private",
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }
  const { id } = await context.params;
  const episode = getEpisodeById(id);
  if (!episode) {
    return NextResponse.json({ error: "에피소드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ episode });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }
  const { id } = await context.params;
  const body = (await request.json()) as {
    title?: string;
    subtitle?: string | null;
    slug?: string;
    episodeOrder?: number;
    playedAt?: string | null;
    visibility?: EpisodeVisibility;
    allowedUsers?: AccessEntry[];
  };

  const updated = updateEpisode(id, {
    title: body.title,
    subtitle: body.subtitle,
    slug: body.slug,
    episodeOrder: typeof body.episodeOrder === "number" ? body.episodeOrder : undefined,
    playedAt: body.playedAt,
    visibility:
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : undefined,
    allowedUsers: Array.isArray(body.allowedUsers) ? body.allowedUsers : undefined,
  });

  if (!updated) {
    return NextResponse.json({ error: "에피소드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ episode: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }
  const { id } = await context.params;
  const deleted = deleteEpisode(id);
  if (!deleted) {
    return NextResponse.json({ error: "에피소드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
