export type CampaignVisibility = "public" | "unlisted" | "restricted" | "private";
export type EpisodeVisibility = "inherit" | CampaignVisibility;
export type EffectiveVisibility = CampaignVisibility;

export type LogSourceFormat =
  | "roll20"
  | "foundry"
  | "ccfolia_raw"
  | "ccfolia_post"
  | "generic";

export type MessageType =
  | "general"
  | "desc"
  | "emote"
  | "roll"
  | "whisper"
  | "system";

export interface AuthUser {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  isAdmin: boolean;
}

export interface AccessEntry {
  discordId: string;
  note: string | null;
}

export interface CampaignRecord {
  id: string;
  slug: string;
  title: string;
  system: string | null;
  period: string | null;
  playedCharacter: string | null;
  description: string | null;
  coverImage: string | null;
  tags: string[];
  visibility: CampaignVisibility;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  episodeCount?: number;
  totalMessages?: number;
  allowedUsers?: AccessEntry[];
}

export interface SpeakerSummary {
  name: string;
  color: string | null;
  avatarUrl: string | null;
  count: number;
}

export interface BookmarkItem {
  seq: number;
  label: string;
  kind?: "chapter" | "day" | "scene" | "divider";
}

export interface EpisodeRecord {
  id: string;
  campaignId: string;
  slug: string;
  title: string;
  subtitle: string | null;
  episodeOrder: number;
  playedAt: string | null;
  sourceFormat: LogSourceFormat;
  visibility: EpisodeVisibility;
  effectiveVisibility?: EffectiveVisibility;
  messageCount: number;
  channels: string[];
  speakers: SpeakerSummary[];
  bookmarks: BookmarkItem[];
  createdAt: string;
  updatedAt: string;
  allowedUsers?: AccessEntry[];
}

export interface ParsedMessage {
  seq: number;
  sourceMsgId: string | null;
  msgType: MessageType;
  channel: string;
  speaker: string;
  userName: string | null;
  speakerColor: string | null;
  avatarUrl: string | null;
  timestamp: string | null;
  contentHtml: string;
  contentText: string;
}

export interface MessageRecord extends ParsedMessage {
  id: number;
  episodeId: string;
}
