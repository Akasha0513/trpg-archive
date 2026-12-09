import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listKnownUsers } from "@/lib/repository";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }
  const users = listKnownUsers();
  return NextResponse.json({ users });
}
