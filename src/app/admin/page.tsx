import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getCurrentUser } from "@/lib/auth";
import {
  getCampaignBySlug,
  listKnownUsers,
  listVisibleCampaigns,
} from "@/lib/repository";
import type { EpisodeRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string; episode?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-zinc-100">
          관리자 전용 페이지입니다
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          환경 변수 <code className="rounded bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 text-xs">ADMIN_DISCORD_IDS</code>에 등록된 Discord 계정으로 로그인해 주세요.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium"
          >
            홈으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  const params = await searchParams;
  const campaigns = listVisibleCampaigns(user);
  const episodesByCampaign: Record<string, EpisodeRecord[]> = {};

  for (const c of campaigns) {
    const detail = getCampaignBySlug(c.slug, user, { directAccess: true });
    episodesByCampaign[c.id] = detail?.episodes || [];
  }

  const knownUsers = listKnownUsers();

  return (
    <AdminDashboard
      initialCampaigns={campaigns}
      episodesByCampaign={episodesByCampaign}
      knownUsers={knownUsers}
      initialCampaignId={params.campaign}
      initialEpisodeId={params.episode}
    />
  );
}
