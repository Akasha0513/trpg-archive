import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getAdminDiscordIds, getAuthSecret, isDevLoginAllowed } from "./config";
import type { AuthUser } from "./types";

export const SESSION_COOKIE_NAME = "trpg_archive_session";
export const OAUTH_STATE_COOKIE_NAME = "trpg_archive_oauth_state";

interface SessionPayload {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
}

export function isAdminDiscordId(discordId: string): boolean {
  if (discordId === "dev-admin" && isDevLoginAllowed()) {
    return true;
  }
  return getAdminDiscordIds().has(discordId);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getAuthSecret());
}

export async function verifySessionToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    const discordId = typeof payload.discordId === "string" ? payload.discordId : "";
    const username = typeof payload.username === "string" ? payload.username : "";
    if (!discordId || !username) return null;

    if (discordId === "dev-admin" && !isDevLoginAllowed()) {
      return null;
    }

    return {
      discordId,
      username,
      globalName: typeof payload.globalName === "string" ? payload.globalName : null,
      avatar: typeof payload.avatar === "string" ? payload.avatar : null,
      isAdmin: isAdminDiscordId(discordId),
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export function getDiscordAvatarUrl(
  discordId: string,
  avatarHash: string | null
): string | null {
  if (!avatarHash) return null;
  if (avatarHash.startsWith("http")) return avatarHash;
  const ext = avatarHash.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${discordId}/${avatarHash}.${ext}?size=64`;
}
