import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { splitEpisodeIntoParts } from "@/lib/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as {
    segments?: { title: string; startSeq: number; endSeq: number }[];
    deleteOriginal?: boolean;
    autoFixDividers?: boolean;
  };

  if (!Array.isArray(body.segments) || body.segments.length < 2) {
    return NextResponse.json(
      { error: "최소 2개 이상의 분할 구간을 지정하세요." },
      { status: 400 }
    );
  }

  try {
    const episodes = splitEpisodeIntoParts({
      episodeId: id,
      segments: body.segments,
      deleteOriginal: Boolean(body.deleteOriginal),
      autoFixDividers: body.autoFixDividers !== false,
    });
    return NextResponse.json({ episodes }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "분할 중 오류가 발생했습니다." },
      { status: 400 }
    );
  }
}
