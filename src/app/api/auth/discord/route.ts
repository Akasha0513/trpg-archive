import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE_NAME } from "@/lib/auth";
import { getAppUrl, isDiscordOAuthConfigured } from "@/lib/config";

export async function GET(request: Request) {
  if (!isDiscordOAuthConfigured()) {
    return NextResponse.json(
      { error: "Discord OAuth가 설정되지 않았습니다. 환경 변수(DISCORD_CLIENT_ID/SECRET)를 확인하세요." },
      { status: 503 }
    );
  }

  const reqUrl = new URL(request.url);
  const nextPath = reqUrl.searchParams.get("next") || "/";
  const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";

  const nonce = crypto.randomBytes(16).toString("hex");
  const statePayload = Buffer.from(JSON.stringify({ nonce, next: safeNext })).toString("base64url");

  const redirectUri = `${getAppUrl()}/api/auth/callback/discord`;
  const authUrl = new URL("https://discord.com/oauth2/authorize");
  authUrl.searchParams.set("client_id", process.env.DISCORD_CLIENT_ID!);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "identify");
  authUrl.searchParams.set("state", statePayload);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: getAppUrl().startsWith("https://"),
    path: "/",
    maxAge: 60 * 10,
  });
  return response;
}
