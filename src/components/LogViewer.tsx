"use client";

import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Dices,
  EyeOff,
  Filter,
  Loader2,
  Lock,
  PanelLeft,
  Search,
  Sparkles,
  Type,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CampaignRecord,
  EpisodeRecord,
  MessageRecord,
} from "@/lib/types";
import { FormatBadge } from "./FormatBadge";
import { VisibilityBadge } from "./VisibilityBadge";

interface LogViewerProps {
  campaign: CampaignRecord;
  episode: EpisodeRecord;
  initialMessages: MessageRecord[];
  initialTotal: number;
  initialOffset: number;
  pageSize: number;
  highlightSeq: number | null;
  prevEpisode: { slug: string; title: string } | null;
  nextEpisode: { slug: string; title: string } | null;
  isAdmin: boolean;
}

const SPEAKER_PALETTE = [
  "#818cf8",
  "#f472b6",
  "#34d399",
  "#fbbf24",
  "#38bdf8",
  "#c084fc",
  "#fb7185",
  "#2dd4bf",
  "#fb923c",
];

function fallbackSpeakerColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return SPEAKER_PALETTE[h % SPEAKER_PALETTE.length];
}

function AvatarImage({
  src,
  speaker,
  color,
}: {
  src: string | null;
  speaker: string;
  color: string;
}) {
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700/80 text-sm font-bold select-none"
        style={{
          backgroundColor: `${color}1f`,
          color,
        }}
      >
        {(speaker || "?").slice(0, 1)}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={speaker}
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-10 w-10 shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 object-cover"
    />
  );
}

export function LogViewer({
  campaign,
  episode,
  initialMessages,
  initialTotal,
  initialOffset,
  pageSize,
  highlightSeq,
  prevEpisode,
  nextEpisode,
  isAdmin,
}: LogViewerProps) {
  const [messages, setMessages] = useState<MessageRecord[]>(initialMessages);
  const [total, setTotal] = useState<number>(initialTotal);
  const [offset, setOffset] = useState<number>(initialOffset);
  const [loading, setLoading] = useState(false);

  const [channel, setChannel] = useState<string>("all");
  const [speaker, setSpeaker] = useState<string>("all");
  const [msgType, setMsgType] = useState<string>("all");
  const [hideWhispers, setHideWhispers] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>("");
  const [activeQuery, setActiveQuery] = useState<string>("");

  const [fontSize, setFontSize] = useState<"sm" | "md" | "lg">("md");
  const [compact, setCompact] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<"bookmarks" | "speakers">(
    episode.bookmarks.length > 0 ? "bookmarks" : "speakers"
  );
  const [activeHighlight, setActiveHighlight] = useState<number | null>(highlightSeq);

  const topRef = useRef<HTMLDivElement>(null);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  const fetchPage = useCallback(
    async (opts: {
      nextOffset: number;
      nextChannel?: string;
      nextSpeaker?: string;
      nextMsgType?: string;
      nextHideWhispers?: boolean;
      nextQuery?: string;
      scrollTop?: boolean;
      jumpSeq?: number | null;
    }) => {
      setLoading(true);
      try {
        const ch = opts.nextChannel ?? channel;
        const sp = opts.nextSpeaker ?? speaker;
        const mt = opts.nextMsgType ?? msgType;
        const hw = opts.nextHideWhispers ?? hideWhispers;
        const q = opts.nextQuery ?? activeQuery;

        const params = new URLSearchParams({
          offset: String(opts.nextOffset),
          limit: String(pageSize),
        });
        if (ch !== "all") params.set("channel", ch);
        if (sp !== "all") params.set("speaker", sp);
        if (mt !== "all") params.set("msgType", mt);
        if (hw) params.set("hideWhispers", "true");
        if (q.trim()) params.set("q", q.trim());

        const res = await fetch(
          `/api/episodes/${encodeURIComponent(episode.id)}/messages?${params.toString()}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          total: number;
          messages: MessageRecord[];
        };
        setMessages(data.messages);
        setTotal(data.total);
        setOffset(opts.nextOffset);

        if (opts.jumpSeq !== undefined && opts.jumpSeq !== null) {
          setActiveHighlight(opts.jumpSeq);
          setTimeout(() => {
            const el = document.getElementById(`msg-seq-${opts.jumpSeq}`);
            el?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
        } else if (opts.scrollTop) {
          topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      } finally {
        setLoading(false);
      }
    },
    [channel, speaker, msgType, hideWhispers, activeQuery, pageSize, episode.id]
  );

  // Scroll to highlighted seq on initial mount if provided
  useEffect(() => {
    if (highlightSeq !== null) {
      const el = document.getElementById(`msg-seq-${highlightSeq}`);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 120);
      }
    }
  }, [highlightSeq]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchInput.trim();
    setActiveQuery(q);
    setActiveHighlight(null);
    fetchPage({ nextOffset: 0, nextQuery: q, scrollTop: true });
  }

  function clearFilters() {
    setChannel("all");
    setSpeaker("all");
    setMsgType("all");
    setHideWhispers(false);
    setSearchInput("");
    setActiveQuery("");
    setActiveHighlight(null);
    fetchPage({
      nextOffset: 0,
      nextChannel: "all",
      nextSpeaker: "all",
      nextMsgType: "all",
      nextHideWhispers: false,
      nextQuery: "",
      scrollTop: true,
    });
  }

  function jumpToBookmark(seq: number) {
    const targetOffset = Math.floor(seq / pageSize) * pageSize;
    // Reset filters so seq maps directly to offset
    setChannel("all");
    setSpeaker("all");
    setMsgType("all");
    setHideWhispers(false);
    setSearchInput("");
    setActiveQuery("");
    setSidebarOpen(false);
    fetchPage({
      nextOffset: targetOffset,
      nextChannel: "all",
      nextSpeaker: "all",
      nextMsgType: "all",
      nextHideWhispers: false,
      nextQuery: "",
      jumpSeq: seq,
    });
  }

  const hasActiveFilter =
    channel !== "all" ||
    speaker !== "all" ||
    msgType !== "all" ||
    hideWhispers ||
    activeQuery.length > 0;

  const fontSizeClass = useMemo(() => {
    if (fontSize === "sm") return "text-[13.5px] leading-relaxed";
    if (fontSize === "lg") return "text-[17px] leading-loose";
    return "text-[15px] leading-relaxed";
  }, [fontSize]);

  return (
    <div ref={topRef} className="mx-auto max-w-6xl px-4 py-6">
      {/* Breadcrumb & Episode Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
          <Link
            href="/"
            className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors shrink-0"
          >
            아카이브
          </Link>
          <span>/</span>
          <Link
            href={`/campaigns/${encodeURIComponent(campaign.slug)}`}
            className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors truncate max-w-[200px]"
          >
            {campaign.title}
          </Link>
        </div>

        {isAdmin && (
          <Link
            href={`/admin?campaign=${encodeURIComponent(campaign.id)}&episode=${encodeURIComponent(episode.id)}`}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            에피소드 설정 / 화자 아바타 / 분할 관리 →
          </Link>
        )}
      </div>

      <div className="mb-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-5">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <FormatBadge format={episode.sourceFormat} />
          {isAdmin && episode.effectiveVisibility && (
            <VisibilityBadge visibility={episode.effectiveVisibility} />
          )}
          {episode.playedAt && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {episode.playedAt}
            </span>
          )}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          {episode.title}
        </h1>
        {episode.subtitle && (
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {episode.subtitle}
          </p>
        )}
      </div>

      {/* Sticky Viewer Toolbar */}
      <div className="sticky top-14 z-30 mb-6 rounded-xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white/95 dark:bg-[#14171f]/95 backdrop-blur-md p-3 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              sidebarOpen
                ? "border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
            목차·화자
            {episode.bookmarks.length > 0 && (
              <span className="rounded bg-zinc-200/80 dark:bg-zinc-800 px-1 text-[10px]">
                {episode.bookmarks.length}
              </span>
            )}
          </button>

          <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="이 로그 내 대사 검색 (Enter)..."
              className="h-9 w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-8 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  if (activeQuery) {
                    setActiveQuery("");
                    fetchPage({ nextOffset: 0, nextQuery: "" });
                  }
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          {episode.speakers.length > 0 && (
            <select
              value={speaker}
              onChange={(e) => {
                const v = e.target.value;
                setSpeaker(v);
                fetchPage({ nextOffset: 0, nextSpeaker: v, scrollTop: true });
              }}
              aria-label="화자 필터"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2.5 text-xs text-zinc-800 dark:text-zinc-200 max-w-[160px]"
            >
              <option value="all">전체 화자 ({episode.speakers.length})</option>
              {episode.speakers.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.count})
                </option>
              ))}
            </select>
          )}

          {episode.channels.length > 1 && (
            <select
              value={channel}
              onChange={(e) => {
                const v = e.target.value;
                setChannel(v);
                fetchPage({ nextOffset: 0, nextChannel: v, scrollTop: true });
              }}
              aria-label="채널 필터"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2.5 text-xs text-zinc-800 dark:text-zinc-200"
            >
              <option value="all">전체 채널</option>
              {episode.channels.map((ch) => (
                <option key={ch} value={ch}>
                  [{ch}]
                </option>
              ))}
            </select>
          )}

          {/* Reading controls */}
          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={() => {
                const next = !hideWhispers;
                setHideWhispers(next);
                fetchPage({ nextOffset: 0, nextHideWhispers: next });
              }}
              title="귓속말 숨기기"
              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                hideWhispers
                  ? "border-purple-500/40 bg-purple-500/15 text-purple-700 dark:text-purple-300"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="hidden md:inline">귓속말 숨김</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = msgType === "roll" ? "all" : "roll";
                setMsgType(next);
                fetchPage({ nextOffset: 0, nextMsgType: next });
              }}
              title="주사위/판정만 보기"
              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                msgType === "roll"
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <Dices className="h-3.5 w-3.5" />
              <span className="hidden md:inline">주사위</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setFontSize((s) => (s === "sm" ? "md" : s === "md" ? "lg" : "sm"))
              }
              title="글자 크기 변경"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <Type className="h-3.5 w-3.5" />
              <span>{fontSize.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={() => setCompact((v) => !v)}
              title="줄 간격 밀도 전환"
              className={`hidden sm:inline-flex h-9 items-center rounded-lg border px-2 text-xs font-medium transition-colors ${
                compact
                  ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {compact ? "촘촘" : "여유"}
            </button>
          </div>
        </div>

        {/* Status / Pagination Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800/80 pt-2 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            {loading ? (
              <span className="inline-flex items-center gap-1 text-indigo-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> 불러오는 중...
              </span>
            ) : (
              <span>
                {total === 0
                  ? "표시할 메시지 없음"
                  : `${(offset + 1).toLocaleString()}–${Math.min(offset + messages.length, total).toLocaleString()} / 총 ${total.toLocaleString()}줄`}
              </span>
            )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded bg-zinc-200/80 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:opacity-80"
              >
                <Filter className="h-3 w-3" /> 필터 초기화
              </button>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() =>
                  fetchPage({ nextOffset: Math.max(0, offset - pageSize), scrollTop: true })
                }
                className="inline-flex h-7 items-center gap-0.5 rounded border border-zinc-200 dark:border-zinc-800 px-2 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> 이전
              </button>
              <select
                value={currentPage}
                onChange={(e) => {
                  const p = Number(e.target.value);
                  fetchPage({ nextOffset: (p - 1) * pageSize, scrollTop: true });
                }}
                aria-label="페이지 선택"
                className="h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-1.5 text-xs"
              >
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <option key={p} value={p}>
                    {p} / {totalPages} 페이지
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() =>
                  fetchPage({ nextOffset: offset + pageSize, scrollTop: true })
                }
                className="inline-flex h-7 items-center gap-0.5 rounded border border-zinc-200 dark:border-zinc-800 px-2 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                다음 <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content + Optional Sidebar */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {sidebarOpen && (
          <aside className="w-full lg:w-72 shrink-0 lg:sticky lg:top-44 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] overflow-hidden shadow-sm">
            <div className="flex border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSidebarTab("bookmarks")}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 transition-colors ${
                  sidebarTab === "bookmarks"
                    ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                목차 ({episode.bookmarks.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("speakers")}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 transition-colors ${
                  sidebarTab === "speakers"
                    ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                화자 ({episode.speakers.length})
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {sidebarTab === "bookmarks" ? (
                episode.bookmarks.length === 0 ? (
                  <p className="p-4 text-center text-xs text-zinc-500">
                    자동 감지된 챕터/장면 마커가 없습니다.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {episode.bookmarks.map((bm, i) => (
                      <button
                        key={`${bm.seq}-${i}`}
                        type="button"
                        onClick={() => jumpToBookmark(bm.seq)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
                      >
                        <span className="truncate">{bm.label}</span>
                        <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                          #{bm.seq + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-1">
                  {episode.speakers.map((s) => {
                    const color = s.color || fallbackSpeakerColor(s.name);
                    const active = speaker === s.name;
                    return (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => {
                          const next = active ? "all" : s.name;
                          setSpeaker(next);
                          fetchPage({ nextOffset: 0, nextSpeaker: next, scrollTop: true });
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold"
                            : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                        }`}
                      >
                        {s.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={s.avatarUrl}
                            alt={s.name}
                            className="h-6 w-6 rounded-md object-cover shrink-0"
                          />
                        ) : (
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                        )}
                        <span className="truncate flex-1">{s.name}</span>
                        <span className="text-[10px] text-zinc-400 shrink-0">
                          {s.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Log Stream */}
        <div className="flex-1 min-w-0 w-full rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-[#12151d] px-4 py-5 sm:px-7 sm:py-7 shadow-sm">
          {messages.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
              조건에 맞는 로그가 없습니다.
            </div>
          ) : (
            <div className={compact ? "space-y-1.5" : "space-y-3"}>
              {messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const isHighlighted = activeHighlight === msg.seq;
                const highlightRing = isHighlighted
                  ? "ring-2 ring-indigo-500 bg-indigo-500/10 rounded-xl"
                  : "";

                // 1. Literary description / narration
                if (msg.msgType === "desc") {
                  return (
                    <div
                      key={msg.id}
                      id={`msg-seq-${msg.seq}`}
                      className={`my-2 rounded-xl bg-zinc-100/80 dark:bg-zinc-800/45 px-5 py-2.5 text-center font-serif italic text-zinc-700 dark:text-zinc-300 ${fontSizeClass} ${highlightRing}`}
                    >
                      <div
                        className="log-html-content"
                        dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                      />
                    </div>
                  );
                }

                // 2. System message
                if (msg.msgType === "system") {
                  return (
                    <div
                      key={msg.id}
                      id={`msg-seq-${msg.seq}`}
                      className={`my-2 flex justify-center ${highlightRing}`}
                    >
                      <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/80 px-4 py-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <Sparkles className="h-3 w-3 shrink-0 text-indigo-400" />
                        <div
                          className="log-html-content"
                          dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                        />
                      </div>
                    </div>
                  );
                }

                // 3. Consecutive message grouping for general/emote/roll/whisper
                const sameGroup =
                  prev !== null &&
                  prev.msgType === msg.msgType &&
                  prev.speaker === msg.speaker &&
                  prev.avatarUrl === msg.avatarUrl &&
                  prev.channel === msg.channel &&
                  msg.speaker !== "" &&
                  msg.msgType === "general";

                const accentColor =
                  msg.speakerColor || fallbackSpeakerColor(msg.speaker || "?");

                if (sameGroup) {
                  return (
                    <div
                      key={msg.id}
                      id={`msg-seq-${msg.seq}`}
                      className={`pl-[52px] ${compact ? "-mt-0.5" : "-mt-1.5"} text-zinc-800 dark:text-zinc-200 ${fontSizeClass} ${highlightRing}`}
                    >
                      <div
                        className="log-html-content"
                        dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                      />
                    </div>
                  );
                }

                const containerStyle =
                  msg.msgType === "whisper"
                    ? "rounded-xl border border-dashed border-purple-500/40 bg-purple-500/[0.06] p-3"
                    : msg.msgType === "roll"
                      ? "rounded-xl border border-amber-500/25 bg-amber-500/[0.05] dark:bg-amber-500/[0.06] p-3"
                      : msg.msgType === "emote"
                        ? "rounded-xl bg-zinc-100/60 dark:bg-zinc-800/35 p-3 italic"
                        : "pt-1.5";

                return (
                  <article
                    key={msg.id}
                    id={`msg-seq-${msg.seq}`}
                    className={`flex items-start gap-3 ${containerStyle} ${highlightRing}`}
                  >
                    <AvatarImage
                      src={msg.avatarUrl}
                      speaker={msg.speaker}
                      color={accentColor}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2 mb-0.5">
                        {msg.speaker && (
                          <span
                            className="font-bold text-sm"
                            style={{ color: accentColor }}
                          >
                            {msg.speaker}
                          </span>
                        )}
                        {msg.userName && msg.userName !== msg.speaker && (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                            ({msg.userName})
                          </span>
                        )}
                        {msg.channel && msg.channel !== "main" && (
                          <span className="rounded bg-zinc-200/80 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
                            {msg.channel}
                          </span>
                        )}
                        {msg.msgType === "whisper" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-600 dark:text-purple-300">
                            <Lock className="h-2.5 w-2.5" /> 귓속말
                          </span>
                        )}
                        {msg.msgType === "roll" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            <Dices className="h-2.5 w-2.5" /> 판정
                          </span>
                        )}
                        {msg.timestamp && (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono">
                            {msg.timestamp}
                          </span>
                        )}
                        <span className="ml-auto text-[10px] font-mono text-zinc-300 dark:text-zinc-700 select-none">
                          #{msg.seq + 1}
                        </span>
                      </div>

                      <div
                        className={`log-html-content text-zinc-800 dark:text-zinc-200 ${fontSizeClass}`}
                        dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Bottom Pagination */}
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-5 text-xs">
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() =>
                  fetchPage({ nextOffset: Math.max(0, offset - pageSize), scrollTop: true })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 font-medium disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" /> 이전 페이지
              </button>
              <span className="text-zinc-500 dark:text-zinc-400">
                {currentPage} / {totalPages} 페이지
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() =>
                  fetchPage({ nextOffset: offset + pageSize, scrollTop: true })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 font-medium disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                다음 페이지 <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Prev / Next Episode Footer */}
      {(prevEpisode || nextEpisode) && (
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {prevEpisode ? (
            <Link
              href={`/campaigns/${encodeURIComponent(campaign.slug)}/${encodeURIComponent(prevEpisode.slug)}`}
              className="flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-4 hover:border-indigo-500/50 transition-colors"
            >
              <ArrowLeft className="h-4 w-4 shrink-0 text-zinc-400" />
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-500">이전 에피소드</div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {prevEpisode.title}
                </div>
              </div>
            </Link>
          ) : (
            <div />
          )}

          {nextEpisode && (
            <Link
              href={`/campaigns/${encodeURIComponent(campaign.slug)}/${encodeURIComponent(nextEpisode.slug)}`}
              className="flex items-center justify-end gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-4 text-right hover:border-indigo-500/50 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-500">다음 에피소드</div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {nextEpisode.title}
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
