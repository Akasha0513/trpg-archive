"use client";

import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Dices,
  EyeOff,
  Filter,
  List,
  Loader2,
  Lock,
  MessageSquare,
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

interface SeriesEpisodeItem {
  slug: string;
  title: string;
  playedAt: string | null;
  messageCount: number;
}

interface LogViewerProps {
  campaign: CampaignRecord;
  episode: EpisodeRecord;
  initialMessages: MessageRecord[];
  initialTotal: number;
  initialOffset: number;
  chunkSize: number;
  highlightSeq: number | null;
  prevEpisode: { slug: string; title: string } | null;
  nextEpisode: { slug: string; title: string } | null;
  seriesEpisodes: SeriesEpisodeItem[];
  isAdmin: boolean;
}

const WIDE_CHAR_RE = /[가-힣ᄀ-ᇿ㄰-㆏㐀-鿿豈-﫿぀-ヿ　-〿＀-｠￠-￦]/;
const NARROW_GLYPHS = "0123456789ABCDEFXYZ#*+=";
const HANJA_GLYPHS = "無明滅影闇秘封印虛空幻夢魔靈眞名消去隱蔽";

function randomScrambleGlyph(ch: string): string {
  if (!WIDE_CHAR_RE.test(ch)) {
    return NARROW_GLYPHS[Math.floor(Math.random() * NARROW_GLYPHS.length)];
  }
  const r = Math.random();
  if (r < 0.6) {
    return String.fromCharCode(0xac00 + Math.floor(Math.random() * 11172));
  }
  if (r < 0.85) {
    return String.fromCharCode(0x30a2 + Math.floor(Math.random() * (0x30f3 - 0x30a2 + 1)));
  }
  return HANJA_GLYPHS[Math.floor(Math.random() * HANJA_GLYPHS.length)];
}

function scrambleElementText(el: Element): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const src = node.nodeValue;
    if (!src || !src.trim()) continue;
    let out = "";
    for (const ch of src) {
      out += /\s/.test(ch) ? ch : randomScrambleGlyph(ch);
    }
    node.nodeValue = out;
  }
}

interface ParsedDiceCard {
  flavor: string | null;
  total: string;
  formula: string;
  dice: { value: string; discarded?: boolean; max?: boolean; min?: boolean }[];
  banner?: { text: string; kind: "crit" | "fumble" | "normal" } | null;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function extractDiceCard(html: string): ParsedDiceCard | null {
  // 1. Roll20 rollresult
  if (html.includes("rolled") && html.includes("formula")) {
    const totalMatch = /<div[^>]*class="[^"]*\brolled\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(
      html
    );
    const formulaMatch =
      /<div[^>]*class="[^"]*\bformula\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (totalMatch && formulaMatch) {
      const total = stripTags(totalMatch[1]);
      const formula = stripTags(formulaMatch[1])
        .replace(/^rolling\s+/i, "")
        .replace(/([+-])/g, " $1 ")
        .replace(/\s+/g, " ")
        .trim();
      const dice: ParsedDiceCard["dice"] = [];
      const dieRe = /<div[^>]*class="[^"]*\bdidroll\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
      let m: RegExpExecArray | null;
      while ((m = dieRe.exec(html))) {
        const val = stripTags(m[1]);
        if (val) dice.push({ value: val });
      }
      if (total) {
        return { flavor: null, total, formula, dice, banner: null };
      }
    }
  }

  // 2. Foundry VTT dice-roll (single roll card)
  const diceRollCount = (html.match(/class="[^"]*\bdice-total\b/gi) || []).length;
  if (diceRollCount === 1) {
    const totalMatch =
      /<div[^>]*class="[^"]*\bdice-total\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (totalMatch) {
      const total = stripTags(totalMatch[1]);
      const flavorMatch =
        /<div[^>]*class="[^"]*\broll-flavor\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
      const flavor = flavorMatch ? stripTags(flavorMatch[1]) : null;

      const partFormulas: string[] = [];
      const pfRe =
        /<span[^>]*class="[^"]*\bpart-formula\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
      let pm: RegExpExecArray | null;
      while ((pm = pfRe.exec(html))) {
        const v = stripTags(pm[1]);
        if (v) partFormulas.push(v);
      }

      // Build clean formula string (matching <li> with or without class attr)
      let formula = "";
      const listMatch =
        /<ol[^>]*class="[^"]*\bformula-list\b[^"]*"[^>]*>([\s\S]*?)<\/ol>/i.exec(html);
      if (listMatch) {
        const tokens: string[] = [];
        let dieIdx = 0;
        let inDieRun = false;
        const liRe = /<li([^>]*)>([\s\S]*?)<\/li>/gi;
        let lm: RegExpExecArray | null;
        while ((lm = liRe.exec(listMatch[1]))) {
          const attrs = lm[1] || "";
          const isDie = /class="[^"]*\bdie\b/i.test(attrs);
          const txt = stripTags(lm[2]);
          if (isDie) {
            if (!inDieRun) {
              tokens.push(partFormulas[dieIdx++] || txt);
              inDieRun = true;
            }
          } else {
            inDieRun = false;
            if (txt) tokens.push(txt);
          }
        }
        formula = tokens.join(" ");
      } else {
        const rawFormulaMatch =
          /<div[^>]*class="[^"]*\bdice-formula\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(
            html
          );
        formula = rawFormulaMatch ? stripTags(rawFormulaMatch[1]) : partFormulas.join(" + ");
      }

      const dice: ParsedDiceCard["dice"] = [];
      const rollRe = /<li[^>]*class="([^"]*\broll\b[^"]*)"[^>]*>([\s\S]*?)<\/li>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rollRe.exec(html))) {
        const cls = rm[1];
        const val = stripTags(rm[2]);
        if (val) {
          dice.push({
            value: val,
            discarded: cls.includes("discarded"),
            max: cls.includes("max"),
            min: cls.includes("min"),
          });
        }
      }

      const bannerMatch =
        /<div[^>]*class="([^"]*\broll-result-banner\b[^"]*)"[^>]*>([\s\S]*?)<\/div>/i.exec(
          html
        );
      const banner = bannerMatch
        ? {
            text: stripTags(bannerMatch[2]),
            kind: (bannerMatch[1].includes("crit")
              ? "crit"
              : bannerMatch[1].includes("fumble")
                ? "fumble"
                : "normal") as "crit" | "fumble" | "normal",
          }
        : null;

      if (total) {
        return { flavor, total, formula, dice, banner };
      }
    }
  }

  // 3. CCFOLIA (raw or post-processed) dice roll: e.g. "(3D6) ＞ 9[2,4,3] ＞ 9" or "(1D4) ＞ 1"
  const plain = stripTags(html);
  const ccMatch = /^(.*?)\s*\(([^()]+)\)\s*[＞>→]\s*(.+)$/.exec(plain);
  if (ccMatch) {
    const rawFlavor = ccMatch[1].trim();
    const formula = ccMatch[2].trim();
    const rightParts = ccMatch[3]
      .split(/[＞>→]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (rightParts.length > 0) {
      // Extract individual dice from bracket notation like "9[2,4,3]"
      const dice: ParsedDiceCard["dice"] = [];
      for (const part of rightParts) {
        const bm = /\[([^\]]+)\]/.exec(part);
        if (bm) {
          for (const v of bm[1].split(/[,\s]+/).filter(Boolean)) {
            dice.push({ value: v });
          }
        }
      }

      // Determine final numeric total and optional outcome banner (e.g. 성공 / 실패)
      let total = "";
      let banner: ParsedDiceCard["banner"] = null;
      const last = rightParts[rightParts.length - 1];
      if (/^-?\d+(?:\.\d+)?$/.test(last)) {
        total = last;
      } else {
        const firstNum = /-?\d+(?:\.\d+)?/.exec(rightParts[0]);
        total = firstNum ? firstNum[0] : last;
        if (rightParts.length >= 2) {
          const isCrit = /대성공|크리티컬|스페셜|クリティカル|スペシャル/i.test(last);
          const isFumble = /대실패|펌블|ファンブル|실패|失敗/i.test(last);
          banner = {
            text: last,
            kind: isCrit ? "crit" : isFumble ? "fumble" : "normal",
          };
        }
      }

      // Avoid repeating bare formula as flavor (e.g. "1D4" + "(1D4)")
      const flavor =
        rawFlavor && rawFlavor.toLowerCase() !== formula.toLowerCase()
          ? rawFlavor
          : null;

      if (total) {
        return { flavor, total, formula, dice, banner };
      }
    }
  }

  return null;
}

function DiceRollCard({ data }: { data: ParsedDiceCard }) {
  return (
    <div className="mt-1 space-y-1.5">
      {data.flavor && (
        <div className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
          {data.flavor}
        </div>
      )}
      <div className="inline-flex items-center gap-3 rounded-lg border border-stone-200 dark:border-zinc-700/80 bg-stone-50/90 dark:bg-[#1a1d27] px-3 py-2 shadow-sm">
        <div className="flex min-w-[2.75rem] h-11 items-center justify-center rounded-md bg-stone-200/80 dark:bg-zinc-800 px-2 font-mono text-xl font-bold text-zinc-900 dark:text-white">
          {data.total}
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          {data.formula && (
            <div className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
              {data.formula}
            </div>
          )}
          {data.dice.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {data.dice.map((d, idx) => (
                <span
                  key={idx}
                  className={`inline-flex min-w-[1.45rem] h-5 items-center justify-center rounded px-1 font-mono text-[11px] font-bold ${
                    d.discarded
                      ? "bg-stone-200/60 dark:bg-zinc-800/60 text-zinc-400 line-through opacity-50"
                      : d.max
                        ? "bg-amber-500/25 text-amber-800 dark:text-amber-300"
                        : d.min
                          ? "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                          : "bg-stone-200/90 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  {d.value}
                </span>
              ))}
              {data.banner && (
                <span
                  className={`ml-1 rounded px-1.5 py-0.5 text-[11px] font-bold ${
                    data.banner.kind === "crit"
                      ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      : data.banner.kind === "fumble"
                        ? "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                        : "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                  }`}
                >
                  {data.banner.text}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const SPEAKER_PALETTE = [
  "#818cf8",
  "#f472b6",
  "#34d399",
  "#f59e0b",
  "#38bdf8",
  "#c084fc",
  "#fb7185",
  "#14b8a6",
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
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-zinc-200/80 dark:border-zinc-700/80 text-sm font-bold select-none"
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
      className="h-10 w-10 shrink-0 rounded-full border border-zinc-200/80 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 object-cover"
    />
  );
}

export function LogViewer({
  campaign,
  episode,
  initialMessages,
  initialTotal,
  initialOffset,
  chunkSize,
  highlightSeq,
  prevEpisode,
  nextEpisode,
  seriesEpisodes,
  isAdmin,
}: LogViewerProps) {
  const [messages, setMessages] = useState<MessageRecord[]>(initialMessages);
  const [total, setTotal] = useState<number>(initialTotal);
  const [startOffset, setStartOffset] = useState<number>(initialOffset);
  const [endOffset, setEndOffset] = useState<number>(
    initialOffset + initialMessages.length
  );

  const [loadingReset, setLoadingReset] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingPrev, setLoadingPrev] = useState(false);

  const [channel, setChannel] = useState<string>("all");
  const [speaker, setSpeaker] = useState<string>("all");
  const [msgType, setMsgType] = useState<string>("all");
  const [hideWhispers, setHideWhispers] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>("");
  const [activeQuery, setActiveQuery] = useState<string>("");

  const [viewMode, setViewMode] = useState<"chat" | "script">("chat");
  const [fontSize, setFontSize] = useState<"sm" | "md" | "lg">("md");
  const [compact, setCompact] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<"series" | "bookmarks" | "speakers">(
    seriesEpisodes.length > 1
      ? "series"
      : episode.bookmarks.length > 0
        ? "bookmarks"
        : "speakers"
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [activeHighlight, setActiveHighlight] = useState<number | null>(highlightSeq);

  const topRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);

  const hasMoreBottom = endOffset < total;
  const hasMoreTop = startOffset > 0;

  // Persist view mode preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem("trpg-archive-view-mode");
      if (saved === "script" || saved === "chat") setViewMode(saved);
    } catch {
      // ignore
    }
  }, []);

  function toggleViewMode() {
    const next = viewMode === "chat" ? "script" : "chat";
    setViewMode(next);
    try {
      localStorage.setItem("trpg-archive-view-mode", next);
    } catch {
      // ignore
    }
  }

  const buildQueryParams = useCallback(
    (opts: {
      offset: number;
      limit: number;
      ch?: string;
      sp?: string;
      mt?: string;
      hw?: boolean;
      q?: string;
    }) => {
      const ch = opts.ch ?? channel;
      const sp = opts.sp ?? speaker;
      const mt = opts.mt ?? msgType;
      const hw = opts.hw ?? hideWhispers;
      const q = opts.q ?? activeQuery;

      const params = new URLSearchParams({
        offset: String(opts.offset),
        limit: String(opts.limit),
      });
      if (ch !== "all") params.set("channel", ch);
      if (sp !== "all") params.set("speaker", sp);
      if (mt !== "all") params.set("msgType", mt);
      if (hw) params.set("hideWhispers", "true");
      if (q.trim()) params.set("q", q.trim());
      return params;
    },
    [channel, speaker, msgType, hideWhispers, activeQuery]
  );

  const loadRange = useCallback(
    async (opts: {
      offset: number;
      nextChannel?: string;
      nextSpeaker?: string;
      nextMsgType?: string;
      nextHideWhispers?: boolean;
      nextQuery?: string;
      scrollTop?: boolean;
      jumpSeq?: number | null;
    }) => {
      setLoadingReset(true);
      try {
        const params = buildQueryParams({
          offset: opts.offset,
          limit: chunkSize,
          ch: opts.nextChannel,
          sp: opts.nextSpeaker,
          mt: opts.nextMsgType,
          hw: opts.nextHideWhispers,
          q: opts.nextQuery,
        });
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
        setStartOffset(opts.offset);
        setEndOffset(opts.offset + data.messages.length);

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
        setLoadingReset(false);
      }
    },
    [buildQueryParams, chunkSize, episode.id]
  );

  const loadMoreBottom = useCallback(async () => {
    if (loadingMoreRef.current || loadingReset || endOffset >= total) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const params = buildQueryParams({
        offset: endOffset,
        limit: chunkSize,
      });
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(episode.id)}/messages?${params.toString()}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        total: number;
        messages: MessageRecord[];
      };
      if (data.messages.length > 0) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const fresh = data.messages.filter((m) => !seen.has(m.id));
          return [...prev, ...fresh];
        });
        setEndOffset((prev) => prev + data.messages.length);
      } else {
        setEndOffset(data.total);
      }
      setTotal(data.total);
    } finally {
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, [buildQueryParams, chunkSize, endOffset, episode.id, loadingReset, total]);

  const loadMoreTop = useCallback(async () => {
    if (loadingPrev || loadingReset || startOffset <= 0) return;
    setLoadingPrev(true);
    const prevScrollHeight = document.documentElement.scrollHeight;
    try {
      const nextStart = Math.max(0, startOffset - chunkSize);
      const count = startOffset - nextStart;
      const params = buildQueryParams({
        offset: nextStart,
        limit: count,
      });
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(episode.id)}/messages?${params.toString()}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        total: number;
        messages: MessageRecord[];
      };
      if (data.messages.length > 0) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const fresh = data.messages.filter((m) => !seen.has(m.id));
          return [...fresh, ...prev];
        });
        setStartOffset(nextStart);
        requestAnimationFrame(() => {
          const delta = document.documentElement.scrollHeight - prevScrollHeight;
          if (delta > 0) window.scrollBy(0, delta);
        });
      }
    } finally {
      setLoadingPrev(false);
    }
  }, [buildQueryParams, chunkSize, episode.id, loadingPrev, loadingReset, startOffset]);

  useEffect(() => {
    const sentinel = bottomSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreBottom();
        }
      },
      { rootMargin: "900px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMoreBottom]);

  // Live width-preserving scramble ticker for FVTT ||정보말소|| (.grail-concealed / .grail-ui-concealed)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nodes = document.querySelectorAll(
        ".log-html-content .grail-concealed, .log-html-content .grail-ui-concealed"
      );
      if (nodes.length === 0) return;
      nodes.forEach((el) => scrambleElementText(el));
    }, 120);
    return () => window.clearInterval(timer);
  }, []);

  // Automatically fade out jump highlight after 2.5s so it never stays stuck
  useEffect(() => {
    if (activeHighlight === null) return;
    const t = window.setTimeout(() => setActiveHighlight(null), 2500);
    return () => window.clearTimeout(t);
  }, [activeHighlight]);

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
    loadRange({ offset: 0, nextQuery: q, scrollTop: true });
  }

  function clearFilters() {
    setChannel("all");
    setSpeaker("all");
    setMsgType("all");
    setHideWhispers(false);
    setSearchInput("");
    setActiveQuery("");
    setActiveHighlight(null);
    loadRange({
      offset: 0,
      nextChannel: "all",
      nextSpeaker: "all",
      nextMsgType: "all",
      nextHideWhispers: false,
      nextQuery: "",
      scrollTop: true,
    });
  }

  function jumpToBookmark(seq: number) {
    const isUnfiltered =
      channel === "all" &&
      speaker === "all" &&
      msgType === "all" &&
      !hideWhispers &&
      !activeQuery;

    setMobileDrawerOpen(false);
    if (isUnfiltered && seq >= startOffset && seq < endOffset) {
      setActiveHighlight(seq);
      const el = document.getElementById(`msg-seq-${seq}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const targetStart = Math.max(0, seq - 20);
    setChannel("all");
    setSpeaker("all");
    setMsgType("all");
    setHideWhispers(false);
    setSearchInput("");
    setActiveQuery("");
    loadRange({
      offset: targetStart,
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
    if (fontSize === "lg") return "text-[16.5px] leading-loose";
    return "text-[14.5px] leading-[1.7]";
  }, [fontSize]);

  const sidebarContent = (
    <div className="rounded-xl border border-stone-200/90 dark:border-zinc-800/90 bg-[#fcfbf9] dark:bg-[#161922] overflow-hidden shadow-sm">
      <div className="flex border-b border-stone-200/80 dark:border-zinc-800 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setSidebarTab("series")}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-2.5 transition-colors ${
            sidebarTab === "series"
              ? "text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500 bg-indigo-500/[0.06]"
              : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <List className="h-3.5 w-3.5" />
          시리즈 ({seriesEpisodes.length})
        </button>
        <button
          type="button"
          onClick={() => setSidebarTab("bookmarks")}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-2.5 transition-colors ${
            sidebarTab === "bookmarks"
              ? "text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500 bg-indigo-500/[0.06]"
              : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" />
          목차 ({episode.bookmarks.length})
        </button>
        <button
          type="button"
          onClick={() => setSidebarTab("speakers")}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-2.5 transition-colors ${
            sidebarTab === "speakers"
              ? "text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500 bg-indigo-500/[0.06]"
              : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          화자 ({episode.speakers.length})
        </button>
      </div>

      <div className="max-h-[65vh] overflow-y-auto p-2">
        {sidebarTab === "series" && (
          <div className="space-y-0.5">
            {seriesEpisodes.map((ep) => {
              const isCurrent = ep.slug === episode.slug;
              return (
                <Link
                  key={ep.slug}
                  href={`/campaigns/${encodeURIComponent(campaign.slug)}/${encodeURIComponent(ep.slug)}`}
                  onClick={() => setMobileDrawerOpen(false)}
                  className={`block rounded-lg px-3 py-2 transition-colors ${
                    isCurrent
                      ? "bg-stone-200/75 dark:bg-zinc-800/90 text-zinc-900 dark:text-white font-semibold"
                      : "text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <div className="text-xs truncate">{ep.title}</div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{ep.playedAt || ""}</span>
                    <span>{ep.messageCount.toLocaleString()}줄</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {sidebarTab === "bookmarks" &&
          (episode.bookmarks.length === 0 ? (
            <p className="p-4 text-center text-xs text-zinc-500">
              감지된 장면/챕터 마커가 없습니다.
            </p>
          ) : (
            <div className="space-y-0.5">
              {episode.bookmarks.map((bm, i) => (
                <button
                  key={`${bm.seq}-${i}`}
                  type="button"
                  onClick={() => jumpToBookmark(bm.seq)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800/60 transition-colors"
                >
                  <span className="truncate">{bm.label}</span>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    #{bm.seq + 1}
                  </span>
                </button>
              ))}
            </div>
          ))}

        {sidebarTab === "speakers" && (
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
                    setMobileDrawerOpen(false);
                    loadRange({ offset: 0, nextSpeaker: next, scrollTop: true });
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold"
                      : "text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  {s.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.avatarUrl}
                      alt={s.name}
                      className="h-6 w-6 rounded-full object-cover shrink-0"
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
    </div>
  );

  return (
    <div ref={topRef} className="mx-auto max-w-[1120px] px-4 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* Left / Main Reading Column (~780px) */}
        <div className="flex-1 min-w-0 w-full max-w-[800px]">
          {/* Header Card */}
          <div className="mb-4 rounded-xl border border-stone-200/90 dark:border-zinc-800/90 bg-[#fcfbf9] dark:bg-[#161922] px-5 py-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Link
                  href="/"
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors shrink-0"
                >
                  아카이브
                </Link>
                <span>›</span>
                <Link
                  href={`/campaigns/${encodeURIComponent(campaign.slug)}`}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors truncate"
                >
                  {campaign.title}
                </Link>
                {campaign.system && (
                  <>
                    <span>·</span>
                    <span className="shrink-0">{campaign.system}</span>
                  </>
                )}
              </div>

              {isAdmin && (
                <Link
                  href={`/admin?campaign=${encodeURIComponent(campaign.id)}&episode=${encodeURIComponent(episode.id)}`}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                >
                  관리 / 분할 →
                </Link>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {episode.title}
              </h1>
              <div className="flex items-center gap-1.5">
                <FormatBadge format={episode.sourceFormat} />
                {isAdmin && episode.effectiveVisibility && (
                  <VisibilityBadge visibility={episode.effectiveVisibility} />
                )}
              </div>
            </div>

            {(episode.subtitle || episode.playedAt) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                {episode.playedAt && <span>{episode.playedAt}</span>}
                {episode.subtitle && <span>{episode.subtitle}</span>}
              </div>
            )}
          </div>

          {/* Slim Sticky Toolbar */}
          <div className="sticky top-14 z-30 mb-4 rounded-xl border border-stone-200/90 dark:border-zinc-800/90 bg-[#fcfbf9]/95 dark:bg-[#161922]/95 backdrop-blur-md px-3 py-2.5 shadow-sm space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Mobile sidebar button */}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen((v) => !v)}
                className="lg:hidden inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-800 px-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                <List className="h-3.5 w-3.5" />
                목록
              </button>

              <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[160px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="대사·화자 검색 (Enter)"
                  className="h-8 w-full rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-100/70 dark:bg-zinc-900 pl-8 pr-7 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      if (activeQuery) {
                        setActiveQuery("");
                        loadRange({ offset: 0, nextQuery: "" });
                      }
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>

              {episode.channels.length > 1 && (
                <select
                  value={channel}
                  onChange={(e) => {
                    const v = e.target.value;
                    setChannel(v);
                    loadRange({ offset: 0, nextChannel: v, scrollTop: true });
                  }}
                  aria-label="채널 필터"
                  className="h-8 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-100/70 dark:bg-zinc-900 px-2 text-xs text-zinc-800 dark:text-zinc-200"
                >
                  <option value="all">전체 채널</option>
                  {episode.channels.map((ch) => (
                    <option key={ch} value={ch}>
                      [{ch}]
                    </option>
                  ))}
                </select>
              )}

              {/* Chat vs Script theme toggle */}
              <button
                type="button"
                onClick={toggleViewMode}
                title="채팅 / 대본 보기 전환"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors"
              >
                {viewMode === "chat" ? (
                  <>
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>채팅</span>
                  </>
                ) : (
                  <>
                    <AlignLeft className="h-3.5 w-3.5" />
                    <span>대본</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !hideWhispers;
                  setHideWhispers(next);
                  loadRange({ offset: 0, nextHideWhispers: next });
                }}
                title="귓속말 숨기기"
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                  hideWhispers
                    ? "border-purple-500/40 bg-purple-500/15 text-purple-700 dark:text-purple-300"
                    : "border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = msgType === "roll" ? "all" : "roll";
                  setMsgType(next);
                  loadRange({ offset: 0, nextMsgType: next });
                }}
                title="주사위/판정만 보기"
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                  msgType === "roll"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
                }`}
              >
                <Dices className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setFontSize((s) => (s === "sm" ? "md" : s === "md" ? "lg" : "sm"))
                }
                title="글자 크기 변경"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-800 px-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                <Type className="h-3.5 w-3.5" />
                <span className="text-[11px]">{fontSize.toUpperCase()}</span>
              </button>

              <button
                type="button"
                onClick={() => setCompact((v) => !v)}
                title="컴팩트 모드 전환"
                className={`hidden sm:inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium transition-colors ${
                  compact
                    ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                    : "border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
                }`}
              >
                {compact ? "촘촘" : "여유"}
              </button>
            </div>

            {(loadingReset || hasActiveFilter) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 dark:border-zinc-800/80 pt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <div className="flex items-center gap-2">
                  {loadingReset ? (
                    <span className="inline-flex items-center gap-1 text-indigo-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> 불러오는 중...
                    </span>
                  ) : (
                    <span>
                      필터 결과 {total.toLocaleString()}줄
                      {speaker !== "all" && ` · 화자: ${speaker}`}
                      {activeQuery && ` · 검색: "${activeQuery}"`}
                    </span>
                  )}
                </div>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 rounded bg-stone-200/80 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    <Filter className="h-3 w-3" /> 초기화
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Mobile Drawer */}
          {mobileDrawerOpen && <div className="lg:hidden mb-4">{sidebarContent}</div>}

          {/* Transcript Card */}
          <div className="rounded-xl border border-stone-200/90 dark:border-zinc-800/90 bg-[#fcfbf9] dark:bg-[#161922] px-4 py-6 sm:px-8 sm:py-8 shadow-sm">
            {hasMoreTop && (
              <div className="mb-6 flex justify-center gap-2">
                <button
                  type="button"
                  disabled={loadingPrev}
                  onClick={loadMoreTop}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 dark:border-zinc-700 bg-stone-100 dark:bg-zinc-900 px-4 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:opacity-90 disabled:opacity-50"
                >
                  {loadingPrev ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5" />
                  )}
                  이전 로그 더 불러오기 ({startOffset.toLocaleString()}줄 남음)
                </button>
                <button
                  type="button"
                  onClick={() => loadRange({ offset: 0, scrollTop: true })}
                  className="rounded-full border border-stone-200 dark:border-zinc-800 px-3 py-1.5 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  처음부터
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
                조건에 맞는 로그가 없습니다.
              </div>
            ) : (
              <div>
                {messages.map((msg, idx) => {
                  const prev = idx > 0 ? messages[idx - 1] : null;
                  const isHighlighted = activeHighlight === msg.seq;
                  const highlightRing = isHighlighted
                    ? "ring-2 ring-indigo-500/80 bg-indigo-500/10 rounded-lg px-2 -mx-2"
                    : "";

                  // 1. Literary description / narration — clean centered italic bold
                  if (msg.msgType === "desc") {
                    const prevWasDesc = prev?.msgType === "desc";
                    return (
                      <div
                        key={msg.id}
                        id={`msg-seq-${msg.seq}`}
                        className={`${prevWasDesc ? "py-1" : "pt-3 pb-1.5"} px-12 text-center italic font-semibold text-zinc-700 dark:text-zinc-200/95 ${fontSizeClass} ${highlightRing}`}
                      >
                        <div
                          className="log-html-content"
                          dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                        />
                      </div>
                    );
                  }

                  // 1.5. Emote (/em) & FVTT Feature Call — same height/width/tone as desc, with 32px left portrait
                  const isFeatureCall = msg.contentHtml.includes("grail-feature-call");
                  if (msg.msgType === "emote" || isFeatureCall) {
                    const prevWasCenter =
                      prev?.msgType === "desc" ||
                      prev?.msgType === "emote" ||
                      Boolean(prev?.contentHtml.includes("grail-feature-call"));
                    const hasInlineGfcPortrait = msg.contentHtml.includes("gfc-portrait");
                    return (
                      <div
                        key={msg.id}
                        id={`msg-seq-${msg.seq}`}
                        className={`relative ${prevWasCenter ? "py-1.5" : "pt-3 pb-1.5"} px-12 text-center italic font-semibold text-zinc-700 dark:text-zinc-200/95 ${fontSizeClass} ${highlightRing}`}
                      >
                        {viewMode === "chat" && msg.avatarUrl && !hasInlineGfcPortrait && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={msg.avatarUrl}
                            alt={msg.speaker}
                            loading="lazy"
                            className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md object-cover"
                          />
                        )}
                        <div className="min-w-0">
                          {!isFeatureCall &&
                            msg.speaker &&
                            !msg.contentText.startsWith(msg.speaker) && (
                              <span className="mr-1.5">
                                {msg.speaker}
                              </span>
                            )}
                          <span
                            className="log-html-content inline"
                            dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                          />
                        </div>
                      </div>
                    );
                  }

                  // 2. System message (including FVTT turn banners)
                  if (msg.msgType === "system") {
                    const isTurnBanner = msg.contentHtml.includes("fvtt-turn-banner");
                    if (isTurnBanner) {
                      return (
                        <div
                          key={msg.id}
                          id={`msg-seq-${msg.seq}`}
                          className={`my-3 relative flex items-center justify-center min-h-[2.5rem] rounded-lg border border-stone-200/90 dark:border-zinc-800 bg-stone-100/80 dark:bg-zinc-900/85 px-12 py-1.5 text-center text-sm font-semibold text-zinc-800 dark:text-zinc-100 overflow-hidden ${highlightRing}`}
                        >
                          {viewMode === "chat" && msg.avatarUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={msg.avatarUrl}
                              alt=""
                              loading="lazy"
                              className="absolute left-0 top-0 h-full w-10 object-cover"
                            />
                          )}
                          <div
                            className="log-html-content"
                            dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                          />
                        </div>
                      );
                    }
                    return (
                      <div
                        key={msg.id}
                        id={`msg-seq-${msg.seq}`}
                        className={`pt-4 pb-1 flex justify-center ${highlightRing}`}
                      >
                        <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-stone-200 dark:border-zinc-800 bg-stone-100/70 dark:bg-zinc-900/70 px-3.5 py-1 text-xs text-zinc-500 dark:text-zinc-400">
                          <Sparkles className="h-3 w-3 shrink-0 text-indigo-400" />
                          <div
                            className="log-html-content"
                            dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                          />
                        </div>
                      </div>
                    );
                  }

                  const accentColor =
                    msg.speakerColor || fallbackSpeakerColor(msg.speaker || "?");

                  // 3. SCRIPT (대본) VIEW MODE
                  if (viewMode === "script") {
                    const sameSpeaker =
                      prev !== null &&
                      prev.speaker === msg.speaker &&
                      prev.msgType === msg.msgType &&
                      msg.speaker !== "";
                    return (
                      <div
                        key={msg.id}
                        id={`msg-seq-${msg.seq}`}
                        className={`group grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] sm:grid-cols-[8rem_minmax(0,1fr)] gap-x-3 items-baseline ${
                          sameSpeaker ? "pt-1" : compact ? "pt-2" : "pt-3"
                        } ${highlightRing}`}
                      >
                        <span
                          className="text-xs font-bold truncate"
                          style={{ color: accentColor }}
                        >
                          {!sameSpeaker ? msg.speaker : ""}
                        </span>
                        <div
                          className={`log-html-content text-zinc-800 dark:text-zinc-200 ${fontSizeClass}`}
                          dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                        />
                      </div>
                    );
                  }

                  // 4. CHAT (채팅) VIEW MODE — clean vertical rhythm like reference
                  const sameGroup =
                    prev !== null &&
                    prev.msgType === msg.msgType &&
                    prev.speaker === msg.speaker &&
                    prev.avatarUrl === msg.avatarUrl &&
                    prev.channel === msg.channel &&
                    msg.speaker !== "" &&
                    msg.msgType === "general";

                  if (sameGroup) {
                    return (
                      <div
                        key={msg.id}
                        id={`msg-seq-${msg.seq}`}
                        className={`group flex gap-3.5 ${compact ? "pt-0.5" : "pt-1"} ${highlightRing}`}
                      >
                        <div className="w-10 shrink-0" />
                        <div
                          className={`flex-1 min-w-0 log-html-content text-zinc-800 dark:text-zinc-200 ${fontSizeClass}`}
                          dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                        />
                      </div>
                    );
                  }

                  const blockSpacing = idx === 0 ? "pt-0" : compact ? "pt-2.5" : "pt-4";
                  const extraBox =
                    msg.msgType === "whisper"
                      ? "mt-3 rounded-xl border border-dashed border-purple-500/35 bg-purple-500/[0.05] p-3"
                      : msg.msgType === "roll"
                        ? "mt-2.5"
                        : blockSpacing;

                  return (
                    <article
                      key={msg.id}
                      id={`msg-seq-${msg.seq}`}
                      className={`group flex items-start gap-3.5 ${extraBox} ${highlightRing}`}
                    >
                      <AvatarImage
                        src={msg.avatarUrl}
                        speaker={msg.speaker}
                        color={accentColor}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-0.5">
                          {msg.speaker && (
                            <span
                              className="font-semibold text-[14px]"
                              style={{ color: accentColor }}
                            >
                              {msg.speaker}
                            </span>
                          )}
                          {msg.userName && msg.userName !== msg.speaker && (
                            <span className="text-xs text-zinc-400 dark:text-zinc-500">
                              {msg.userName}
                            </span>
                          )}
                          {msg.channel && msg.channel !== "main" && (
                            <span className="rounded bg-stone-200/80 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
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
                          <span className="ml-auto text-[10px] font-mono text-zinc-400/0 group-hover:text-zinc-400 dark:group-hover:text-zinc-600 transition-colors select-none">
                            #{msg.seq + 1}
                          </span>
                        </div>

                        {msg.msgType === "roll" && extractDiceCard(msg.contentHtml) ? (
                          <DiceRollCard data={extractDiceCard(msg.contentHtml)!} />
                        ) : (
                          <div
                            className={`log-html-content text-zinc-800 dark:text-zinc-200 ${fontSizeClass} ${
                              msg.msgType === "roll"
                                ? "mt-1 inline-block max-w-full rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50/90 dark:bg-zinc-900/75 px-3 py-2"
                                : ""
                            }`}
                            dangerouslySetInnerHTML={{ __html: msg.contentHtml }}
                          />
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Infinite scroll sentinel */}
            <div ref={bottomSentinelRef} className="mt-8 flex justify-center py-4">
              {loadingMore ? (
                <span className="inline-flex items-center gap-2 text-xs text-indigo-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> 다음 로그 불러오는 중...
                </span>
              ) : hasMoreBottom ? (
                <button
                  type="button"
                  onClick={loadMoreBottom}
                  className="rounded-full border border-stone-200 dark:border-zinc-800 px-4 py-1.5 text-xs text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  더 불러오기 ({(total - endOffset).toLocaleString()}줄 남음)
                </button>
              ) : messages.length > 0 ? (
                <span className="text-xs text-zinc-400 dark:text-zinc-600">
                  — 총 {total.toLocaleString()}줄 · 끝 —
                </span>
              ) : null}
            </div>
          </div>

          {/* Prev / Next Episode Footer */}
          {(prevEpisode || nextEpisode) && (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {prevEpisode ? (
                <Link
                  href={`/campaigns/${encodeURIComponent(campaign.slug)}/${encodeURIComponent(prevEpisode.slug)}`}
                  className="flex items-center gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#fcfbf9] dark:bg-[#161922] p-4 hover:border-indigo-500/50 transition-colors"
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
                  className="flex items-center justify-end gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#fcfbf9] dark:bg-[#161922] p-4 text-right hover:border-indigo-500/50 transition-colors"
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

        {/* Sticky Right Sidebar (Desktop) */}
        <aside className="hidden lg:block w-[280px] shrink-0 sticky top-20">
          {sidebarContent}
        </aside>
      </div>

      {/* Floating Scroll Top & Bottom buttons */}
      <div className="fixed bottom-6 right-6 z-40 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          title="맨 위로"
          aria-label="맨 위로"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300/90 dark:border-zinc-700 bg-[#fcfbf9]/95 dark:bg-zinc-900/95 text-zinc-700 dark:text-zinc-200 shadow-md backdrop-blur hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() =>
            window.scrollTo({
              top: document.documentElement.scrollHeight,
              behavior: "smooth",
            })
          }
          title="맨 아래로"
          aria-label="맨 아래로"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300/90 dark:border-zinc-700 bg-[#fcfbf9]/95 dark:bg-zinc-900/95 text-zinc-700 dark:text-zinc-200 shadow-md backdrop-blur hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
