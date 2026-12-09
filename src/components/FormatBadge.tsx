import type { LogSourceFormat } from "@/lib/types";

const LABELS: Record<LogSourceFormat, { label: string; className: string }> = {
  roll20: {
    label: "Roll20",
    className: "bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-500/25",
  },
  foundry: {
    label: "Foundry VTT",
    className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25",
  },
  ccfolia_raw: {
    label: "CCFOLIA",
    className: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  ccfolia_post: {
    label: "CCFOLIA+",
    className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
  },
  generic: {
    label: "HTML",
    className: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-500/25",
  },
};

export function FormatBadge({ format }: { format: LogSourceFormat }) {
  const info = LABELS[format] || LABELS.generic;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${info.className}`}
    >
      {info.label}
    </span>
  );
}
