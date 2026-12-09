import { NextResponse } from "next/server";
import { cacheExternalImage } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";
import {
  deleteCampaign,
  getCampaignById,
  updateCampaign,
} from "@/lib/repository";
import type { AccessEntry, CampaignVisibility } from "@/lib/types";

const VALID_VISIBILITIES = new Set<CampaignVisibility>([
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
  const campaign = getCampaignById(id);
  if (!campaign) {
    return NextResponse.json({ error: "캠페인을 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ campaign });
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
  };

  let coverImage = body.coverImage;
  if (typeof coverImage === "string" && /^https?:\/\//i.test(coverImage.trim())) {
    const cached = await cacheExternalImage(coverImage.trim());
    if (cached.localUrl) coverImage = cached.localUrl;
  }

  const updated = updateCampaign(id, {
    title: body.title,
    slug: body.slug,
    system: body.system,
    period: body.period,
    playedCharacter: body.playedCharacter,
    description: body.description,
    coverImage,
    tags: Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean)
      : undefined,
    visibility:
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : undefined,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
    allowedUsers: Array.isArray(body.allowedUsers) ? body.allowedUsers : undefined,
  });

  if (!updated) {
    return NextResponse.json({ error: "캠페인을 찾을 수 없습니다." }, { status: 404 });
  }

  return NextResponse.json({ campaign: updated });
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
  const deleted = deleteCampaign(id);
  if (!deleted) {
    return NextResponse.json({ error: "캠페인을 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
