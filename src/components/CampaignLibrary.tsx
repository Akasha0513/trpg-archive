"use client";

import { BookMarked, Calendar, Layers, MessageSquare, Search, Shield, Tag, User } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { AuthUser, CampaignRecord } from "@/lib/types";
import { VisibilityBadge } from "./VisibilityBadge";

interface CampaignLibraryProps {
  campaigns: CampaignRecord[];
  user: AuthUser | null;
  siteDescription: string;
}

const CARD_GRADIENTS = [
  "from-indigo-600/30 via-slate-900/60 to-zinc-900",
  "from-rose-600/25 via-slate-900/60 to-zinc-900",
  "from-emerald-600/25 via-slate-900/60 to-zinc-900",
  "from-amber-600/25 via-slate-900/60 to-zinc-900",
  "from-violet-600/30 via-slate-900/60 to-zinc-900",
  "from-sky-600/25 via-slate-900/60 to-zinc-900",
];

function hashIndex(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h % CARD_GRADIENTS.length;
}

export function CampaignLibrary({
  campaigns,
  user,
  siteDescription,
}: CampaignLibraryProps) {
  const [query, setQuery] = useState("");
  const [selectedSystem, setSelectedSystem] = useState<string>("all");
  const [selectedTag, setSelectedTag] = useState<string>("all");

  const systems = useMemo(() => {
    const set = new Set<string>();
    for (const c of campaigns) {
      if (c.system) set.add(c.system);
    }
    return Array.from(set).sort();
  }, [campaigns]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of campaigns) {
      for (const t of c.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [campaigns]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (selectedSystem !== "all" && c.system !== selectedSystem) return false;
      if (selectedTag !== "all" && !c.tags.includes(selectedTag)) return false;
      if (q) {
        const hay = `${c.title} ${c.system || ""} ${c.description || ""} ${c.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [campaigns, query, selectedSystem, selectedTag]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            세션 아카이브
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            {siteDescription}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Search className="h-3.5 w-3.5" />
            대사 전체 검색
          </Link>
          {user?.isAdmin && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors shadow-sm"
            >
              <Shield className="h-3.5 w-3.5" />
              캠페인 / 로그 관리
            </Link>
          )}
        </div>
      </div>

      {/* Filters */}
      {campaigns.length > 0 && (
        <div className="mb-6 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="캠페인 제목, 시스템, 태그 필터..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {systems.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedSystem("all")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    selectedSystem === "all"
                      ? "bg-indigo-600 text-white"
                      : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                  }`}
                >
                  전체 시스템
                </button>
                {systems.map((sys) => (
                  <button
                    key={sys}
                    type="button"
                    onClick={() => setSelectedSystem(sys === selectedSystem ? "all" : sys)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      selectedSystem === sys
                        ? "bg-indigo-600 text-white"
                        : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                    }`}
                  >
                    {sys}
                  </button>
                ))}
              </div>
            )}
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-zinc-400 mr-0.5" />
              {selectedTag !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedTag("all")}
                  className="rounded-md bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-700 dark:text-zinc-300"
                >
                  태그 초기화 ✕
                </button>
              )}
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag === selectedTag ? "all" : tag)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    selectedTag === tag
                      ? "border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                      : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700"
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white/50 dark:bg-zinc-900/40 p-12 text-center">
          <BookMarked className="mx-auto h-10 w-10 text-zinc-400 dark:text-zinc-600" />
          <h2 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-200">
            {campaigns.length === 0
              ? "열람 가능한 캠페인이 아직 없습니다"
              : "조건에 맞는 캠페인이 없습니다"}
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {campaigns.length === 0
              ? user?.isAdmin
                ? "관리 페이지에서 첫 캠페인을 만들고 HTML 로그를 업로드해 보세요."
                : "비공개 또는 지정 계정 전용 로그는 Discord 로그인 후 확인할 수 있습니다."
              : "필터나 검색어를 바꿔보세요."}
          </p>
          {campaigns.length === 0 && user?.isAdmin && (
            <Link
              href="/admin"
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
            >
              관리 페이지로 이동
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((campaign) => {
            const grad = CARD_GRADIENTS[hashIndex(campaign.id)];
            return (
              <Link
                key={campaign.id}
                href={`/campaigns/${encodeURIComponent(campaign.slug)}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-[#14171f] shadow-sm hover:border-indigo-500/50 dark:hover:border-indigo-500/50 hover:shadow-md transition-all"
              >
                {/* Cover banner */}
                <div className="relative h-36 w-full overflow-hidden bg-zinc-900">
                  {campaign.coverImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={campaign.coverImage}
                      alt={campaign.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div
                      className={`h-full w-full bg-gradient-to-br ${grad} flex items-end p-4`}
                    >
                      <span className="text-3xl font-black tracking-tight text-white/10 select-none truncate">
                        {campaign.title}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    {campaign.system ? (
                      <span className="rounded-md bg-black/55 backdrop-blur-sm border border-white/15 px-2 py-0.5 text-[11px] font-medium text-zinc-100">
                        {campaign.system}
                      </span>
                    ) : (
                      <span />
                    )}
                    {user?.isAdmin && (
                      <VisibilityBadge visibility={campaign.visibility} />
                    )}
                  </div>

                  <div className="absolute bottom-3 left-3.5 right-3.5">
                    <h2 className="text-lg font-bold text-white leading-snug line-clamp-2 drop-shadow-sm">
                      {campaign.title}
                    </h2>
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div className="space-y-2">
                    {(campaign.period || campaign.playedCharacter) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {campaign.period && (
                          <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            <span>{campaign.period}</span>
                          </span>
                        )}
                        {campaign.playedCharacter && (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <User className="h-3.5 w-3.5 shrink-0" />
                            <span>{campaign.playedCharacter}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 whitespace-pre-line line-clamp-4 min-h-[2.5rem]">
                      {campaign.description || "설명이 등록되지 않은 캠페인입니다."}
                    </p>
                  </div>

                  <div className="mt-4 space-y-3">
                    {campaign.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {campaign.tags.slice(0, 5).map((t) => (
                          <span
                            key={t}
                            className="rounded bg-zinc-100 dark:bg-zinc-800/80 px-1.5 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-400"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800/80 pt-3 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3.5 w-3.5" />
                        {campaign.episodeCount ?? 0}개 에피소드
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        {(campaign.totalMessages ?? 0).toLocaleString()}줄
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
