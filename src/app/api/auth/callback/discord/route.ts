import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { getAppUrl, isDiscordOAuthConfigured } from "@/lib/config";
import { upsertUser } from "@/lib/repository";

interface DiscordTokenResponse {
  access_token?: string;
  token_type?: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export async function GET(request: Request) {
  const appUrl = getAppUrl();
  if (!isDiscordOAuthConfigured()) {
    return NextResponse.redirect(`${appUrl}/?auth_error=not_configured`);
  }

  const reqUrl = new URL(request.url);
  const code = reqUrl.searchParams.get("code");
  const stateRaw = reqUrl.searchParams.get("state");

  if (!code || !stateRaw) {
    return NextResponse.redirect(`${appUrl}/?auth_error=missing_code`);
  }

  let parsedState: { nonce?: string; next?: string } = {};
  try {
    parsedState = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8"));
  } catch {
    return NextResponse.redirect(`${appUrl}/?auth_error=invalid_state`);
  }

  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  if (!expectedNonce || parsedState.nonce !== expectedNonce) {
    return NextResponse.redirect(`${appUrl}/?auth_error=state_mismatch`);
  }

  const redirectUri = `${appUrl}/api/auth/callback/discord`;
  const tokenBody = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID!,
    client_secret: process.env.DISCORD_CLIENT_SECRET!,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody.toString(),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(`${appUrl}/?auth_error=token_exchange_failed`);
  }

  const tokenJson = (await tokenRes.json()) as DiscordTokenResponse;
  if (!tokenJson.access_token) {
    return NextResponse.redirect(`${appUrl}/?auth_error=no_access_token`);
  }

  const userRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });

  if (!userRes.ok) {
    return NextResponse.redirect(`${appUrl}/?auth_error=user_fetch_failed`);
  }

  const discordUser = (await userRes.json()) as DiscordUserResponse;
  upsertUser({
    discordId: discordUser.id,
    username: discordUser.username,
    globalName: discordUser.global_name ?? null,
    avatar: discordUser.avatar ?? null,
  });

  const sessionToken = await signSessionToken({
    discordId: discordUser.id,
    username: discordUser.username,
    globalName: discordUser.global_name ?? null,
    avatar: discordUser.avatar ?? null,
  });

  const safeNext =
    parsedState.next && parsedState.next.startsWith("/") && !parsedState.next.startsWith("//")
      ? parsedState.next
      : "/";

  const response = NextResponse.redirect(`${appUrl}${safeNext}`);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
