import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogViewer } from "@/components/LogViewer";
import { getCurrentUser } from "@/lib/auth";
import { getEpisodeBySlugs, queryEpisodeMessages } from "@/lib/repository";

export const dynamic = "force-dynamic";

const CHUNK_SIZE = 200;

export default async function EpisodeViewerPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; episodeSlug: string }>;
  searchParams: Promise<{ seq?: string }>;
}) {
  const { slug, episodeSlug } = await params;
  const { seq: seqParam } = await searchParams;
  const user = await getCurrentUser();

  const data = getEpisodeBySlugs(
    decodeURIComponent(slug),
    decodeURIComponent(episodeSlug),
    user
  );

  if (!data) {
    if (!user) {
      return (
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <Lock className="mx-auto h-10 w-10 text-zinc-400" />
          <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-zinc-100">
            열람 권한이 필요하거나 없는 로그입니다
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            비공개 또는 지정 계정 전용 세션이라면 Discord로 로그인해 주세요.
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300"
            >
              홈으로 돌아가기
            </Link>
          </div>
        </div>
      );
    }
    notFound();
  }

  const parsedSeq =
    seqParam !== undefined && !Number.isNaN(Number(seqParam))
      ? Math.max(0, Math.floor(Number(seqParam)))
      : null;

  const initialOffset = parsedSeq !== null ? Math.max(0, parsedSeq - 20) : 0;

  const { total, messages } = queryEpisodeMessages(data.episode.id, {
    offset: initialOffset,
    limit: CHUNK_SIZE,
  });

  return (
    <LogViewer
      campaign={data.campaign}
      episode={data.episode}
      initialMessages={messages}
      initialTotal={total}
      initialOffset={initialOffset}
      chunkSize={CHUNK_SIZE}
      highlightSeq={parsedSeq}
      prevEpisode={data.prevEpisode}
      nextEpisode={data.nextEpisode}
      seriesEpisodes={data.seriesEpisodes}
      isAdmin={Boolean(user?.isAdmin)}
    />
  );
}
