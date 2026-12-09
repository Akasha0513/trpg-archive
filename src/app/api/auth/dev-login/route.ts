import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { getAppUrl, isDevLoginAllowed } from "@/lib/config";
import { upsertUser } from "@/lib/repository";

export async function POST() {
  if (!isDevLoginAllowed()) {
    return NextResponse.json(
      { error: "로컬 개발 로그인이 비활성화되어 있습니다." },
      { status: 403 }
    );
  }

  const user = {
    discordId: "dev-admin",
    username: "local-admin",
    globalName: "로컬 관리자",
    avatar: null,
  };
  upsertUser(user);

  const token = await signSessionToken(user);
  const response = NextResponse.json({ ok: true, user: { ...user, isAdmin: true } });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getAppUrl().startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
