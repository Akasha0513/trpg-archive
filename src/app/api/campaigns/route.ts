import { NextResponse } from "next/server";
import { cacheExternalImage } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";
import { createCampaign, listVisibleCampaigns } from "@/lib/repository";
import type { AccessEntry, CampaignVisibility } from "@/lib/types";

const VALID_VISIBILITIES = new Set<CampaignVisibility>([
  "public",
  "unlisted",
  "restricted",
  "private",
]);

export async function GET() {
  const user = await getCurrentUser();
  const campaigns = listVisibleCampaigns(user);
  return NextResponse.json({ campaigns });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const body = (await request.json()) as {
    title?: string;
    slug?: string;
    system?: string;
    period?: string;
    playedCharacter?: string;
    description?: string;
    coverImage?: string;
    tags?: string[];
    visibility?: CampaignVisibility;
    sortOrder?: number;
    allowedUsers?: AccessEntry[];
  };

  if (!body.title?.trim()) {
    return NextResponse.json({ error: "캠페인 제목을 입력하세요." }, { status: 400 });
  }

  const visibility =
    body.visibility && VALID_VISIBILITIES.has(body.visibility)
      ? body.visibility
      : "private";

  let coverImage = body.coverImage?.trim() || null;
  if (coverImage && /^https?:\/\//i.test(coverImage)) {
    const cached = await cacheExternalImage(coverImage);
    if (cached.localUrl) coverImage = cached.localUrl;
  }

  const campaign = createCampaign({
    title: body.title,
    slug: body.slug,
    system: body.system,
    period: body.period,
    playedCharacter: body.playedCharacter,
    description: body.description,
    coverImage,
    tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : [],
    visibility,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : 0,
    allowedUsers: Array.isArray(body.allowedUsers) ? body.allowedUsers : [],
  });

  return NextResponse.json({ campaign }, { status: 201 });
}
