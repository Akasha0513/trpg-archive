import { EyeOff, Globe, Link2, Lock, Users } from "lucide-react";
import type { EpisodeVisibility } from "@/lib/types";

const CONFIG: Record<
  EpisodeVisibility,
  { label: string; className: string; Icon: typeof Globe }
> = {
  public: {
    label: "전체 공개",
    className:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    Icon: Globe,
  },
  unlisted: {
    label: "링크 공개",
    className:
      "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
    Icon: Link2,
  },
  restricted: {
    label: "지정 계정",
    className:
      "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    Icon: Users,
  },
  private: {
    label: "비공개",
    className:
      "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    Icon: Lock,
  },
  inherit: {
    label: "캠페인 설정 따름",
    className:
      "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/25",
    Icon: EyeOff,
  },
};

export function VisibilityBadge({
  visibility,
  compact = false,
}: {
  visibility: EpisodeVisibility;
  compact?: boolean;
}) {
  const { label, className, Icon } = CONFIG[visibility] || CONFIG.private;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {!compact && <span>{label}</span>}
    </span>
  );
}
