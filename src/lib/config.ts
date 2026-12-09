import path from "node:path";

export function getDataDir(): string {
  const configured = process.env.DATA_DIR || "./data";
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export function getAppUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function getSiteName(): string {
  return process.env.NEXT_PUBLIC_SITE_NAME || "TRPG Archive";
}

export function getSiteDescription(): string {
  return process.env.NEXT_PUBLIC_SITE_DESCRIPTION || "TRPG 세션 로그 보관소";
}

export function getAdminDiscordIds(): Set<string> {
  const raw = process.env.ADMIN_DISCORD_IDS || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

export function isDiscordOAuthConfigured(): boolean {
  return Boolean(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET);
}

export function isDevLoginAllowed(): boolean {
  return process.env.ALLOW_DEV_LOGIN === "true";
}

export function getAuthSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "dev-insecure-fallback-secret-change-in-production";
  return new TextEncoder().encode(secret);
}
