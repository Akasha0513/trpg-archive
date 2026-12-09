import {
  ArrowLeft,
  Calendar,
  ChevronRight,
  Lock,
  MessageSquare,
  Shield,
  User,
  Users,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormatBadge } from "@/components/FormatBadge";
import { VisibilityBadge } from "@/components/VisibilityBadge";
import { getCurrentUser } from "@/lib/auth";
import { getCampaignBySlug } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const user = await getCurrentUser();
  const data = getCampaignBySlug(decodedSlug, user, { directAccess: true });

  if (!data) {
    // Distinguish between not found and unauthorized cleanly
    if (!user) {
      return (
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <Lock className="mx-auto h-10 w-10 text-zinc-400" />
          <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-zinc-100">
            접근 권한이 필요하거나 없는 캠페인입니다
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            비공개 또는 지정 계정 전용 캠페인이라면 Discord 로그인 후 다시 시도해 주세요.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/"
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300"
            >
              목록으로
            </Link>
          </div>
        </div>
      );
    }
    notFound();
  }

  const { campaign, episodes } = data;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-5 flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          아카이브 목록으로
        </Link>

        {user?.isAdmin && (
          <Link
            href={`/admin?campaign=${encodeURIComponent(campaign.id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors"
          >
            <Shield className="h-3.5 w-3.5" />
            이 캠페인 관리 / 로그 업로드
          </Link>
        )}
      </div>

      {/* Campaign Header */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] shadow-sm">
        {campaign.coverImage && (
          <div className="relative h-48 sm:h-56 w-full overflow-hidden bg-zinc-900">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={campaign.coverImage}
              alt={campaign.title}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          </div>
        )}

        <div className="p-6">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {campaign.system && (
              <span className="rounded-md bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {campaign.system}
              </span>
            )}
            {campaign.period && (
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                <Calendar className="h-3 w-3" />
                {campaign.period}
              </span>
            )}
            {campaign.playedCharacter && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <User className="h-3 w-3" />
                {campaign.playedCharacter}
              </span>
            )}
            {user?.isAdmin && <VisibilityBadge visibility={campaign.visibility} />}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            {campaign.title}
          </h1>

          {campaign.description && (
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">
              {campaign.description}
            </p>
          )}

          {campaign.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {campaign.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-md bg-zinc-100 dark:bg-zinc-800/80 px-2 py-0.5 text-xs text-zinc-600 dark:text-zinc-400"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Episode List */}
      <div className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            에피소드 ({episodes.length})
          </h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            총 {(campaign.totalMessages ?? 0).toLocaleString()}줄
          </span>
        </div>

        {episodes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            아직 등록된 에피소드가 없습니다.
          </div>
        ) : (
          <div className="space-y-3">
            {episodes.map((ep, idx) => (
              <Link
                key={ep.id}
                href={`/campaigns/${encodeURIComponent(campaign.slug)}/${encodeURIComponent(ep.slug)}`}
                className="group flex items-center justify-between gap-4 rounded-xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-[#14171f] p-4 hover:border-indigo-500/50 hover:shadow-sm transition-all"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 text-xs font-mono font-semibold text-zinc-600 dark:text-zinc-400">
                      {idx + 1}
                    </span>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate">
                      {ep.title}
                    </h3>
                    <FormatBadge format={ep.sourceFormat} />
                    {user?.isAdmin && ep.visibility !== "inherit" && (
                      <VisibilityBadge visibility={ep.visibility} />
                    )}
                  </div>

                  {ep.subtitle && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                      {ep.subtitle}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {ep.messageCount.toLocaleString()}줄
                    </span>
                    {ep.speakers.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        등장 화자 {ep.speakers.length}명
                      </span>
                    )}
                    {ep.playedAt && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {ep.playedAt}
                      </span>
                    )}
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
