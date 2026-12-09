"use client";

import { ArrowRight, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { GlobalSearchHit } from "@/lib/repository";

interface GlobalSearchClientProps {
  campaigns: { slug: string; title: string }[];
  initialQuery?: string;
}

export function GlobalSearchClient({
  campaigns,
  initialQuery = "",
}: GlobalSearchClientProps) {
  const [query, setQuery] = useState(initialQuery);
  const [campaignSlug, setCampaignSlug] = useState("");
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);

  async function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearched(true);
    try {
      const params = new URLSearchParams({ q: trimmed, limit: "80" });
      if (campaignSlug) params.set("campaign", campaignSlug);
      const res = await fetch(`/api/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { hits: GlobalSearchHit[] };
        setHits(data.hits);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          전체 대사 검색
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          열람 권한이 있는 모든 캠페인과 세션 로그의 대사·화자를 검색합니다.
        </p>
      </div>

      <form onSubmit={runSearch} className="mb-8 flex flex-col gap-2.5 sm:flex-row">
        <select
          value={campaignSlug}
          onChange={(e) => setCampaignSlug(e.target.value)}
          className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 focus:border-indigo-500 focus:outline-none sm:w-52"
        >
          <option value="">전체 캠페인</option>
          {campaigns.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.title}
            </option>
          ))}
        </select>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="검색할 대사나 캐릭터명을 입력하세요..."
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          검색
        </button>
      </form>

      {searched && !loading && hits.length === 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
          일치하는 대사를 찾지 못했습니다.
        </div>
      )}

      {hits.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            검색 결과 {hits.length}건 (최대 80건 표시)
          </p>
          {hits.map((hit) => (
            <Link
              key={hit.messageId}
              href={`/campaigns/${encodeURIComponent(hit.campaignSlug)}/${encodeURIComponent(hit.episodeSlug)}?seq=${hit.seq}`}
              className="block rounded-xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-[#14171f] p-4 hover:border-indigo-500/50 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                    {hit.campaignTitle}
                  </span>
                  <span>/</span>
                  <span className="truncate">{hit.episodeTitle}</span>
                  <span className="text-zinc-400 dark:text-zinc-600">#{hit.seq + 1}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium shrink-0">
                  위치로 이동 <ArrowRight className="h-3 w-3" />
                </span>
              </div>
              <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                {hit.speaker && (
                  <span className="font-semibold text-zinc-900 dark:text-white mr-2">
                    {hit.speaker}
                  </span>
                )}
                <span className="line-clamp-3">{hit.contentText}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
