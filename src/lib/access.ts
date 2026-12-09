import { getDb } from "./db";
import type {
  AuthUser,
  CampaignVisibility,
  EffectiveVisibility,
  EpisodeVisibility,
} from "./types";

export function hasCampaignAllowlist(campaignId: string, discordId: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT 1 AS ok FROM campaign_access WHERE campaign_id = ? AND discord_id = ?"
    )
    .get(campaignId, discordId) as { ok: number } | undefined;
  return Boolean(row);
}

export function hasEpisodeAllowlist(episodeId: string, discordId: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT 1 AS ok FROM episode_access WHERE episode_id = ? AND discord_id = ?"
    )
    .get(episodeId, discordId) as { ok: number } | undefined;
  return Boolean(row);
}

export function canViewCampaign(
  campaignId: string,
  visibility: CampaignVisibility,
  user: AuthUser | null,
  options?: { directAccess?: boolean }
): boolean {
  if (user?.isAdmin) return true;

  switch (visibility) {
    case "public":
      return true;
    case "unlisted":
      return Boolean(options?.directAccess);
    case "restricted":
      return Boolean(user && hasCampaignAllowlist(campaignId, user.discordId));
    case "private":
    default:
      return false;
  }
}

export function resolveEffectiveVisibility(
  campaignVisibility: CampaignVisibility,
  episodeVisibility: EpisodeVisibility
): EffectiveVisibility {
  return episodeVisibility === "inherit" ? campaignVisibility : episodeVisibility;
}

export function canViewEpisode(
  campaignId: string,
  campaignVisibility: CampaignVisibility,
  episodeId: string,
  episodeVisibility: EpisodeVisibility,
  user: AuthUser | null,
  options?: { directAccess?: boolean }
): boolean {
  if (user?.isAdmin) return true;

  const effective = resolveEffectiveVisibility(campaignVisibility, episodeVisibility);

  switch (effective) {
    case "public":
      return true;
    case "unlisted":
      return Boolean(options?.directAccess);
    case "restricted": {
      if (!user) return false;
      if (episodeVisibility === "restricted") {
        return hasEpisodeAllowlist(episodeId, user.discordId);
      }
      return hasCampaignAllowlist(campaignId, user.discordId);
    }
    case "private":
    default:
      return false;
  }
}
