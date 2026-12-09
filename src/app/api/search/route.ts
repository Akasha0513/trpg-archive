import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchArchiveMessages } from "@/lib/repository";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const q = url.searchParams.get("q") || "";
  const campaignSlug = url.searchParams.get("campaign") || undefined;
  const limit = Number(url.searchParams.get("limit") || "60");

  if (!q.trim()) {
    return NextResponse.json({ hits: [] });
  }

  const hits = searchArchiveMessages(user, q, {
    campaignSlug,
    limit: Number.isNaN(limit) ? 60 : limit,
  });

  return NextResponse.json({ hits });
}
