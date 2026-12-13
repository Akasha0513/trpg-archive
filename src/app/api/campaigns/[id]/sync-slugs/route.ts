import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { syncCampaignEpisodeSlugsAndFiles } from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const result = syncCampaignEpisodeSlugsAndFiles(id);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "정리 중 오류가 발생했습니다." },
      { status: 400 }
    );
  }
}
