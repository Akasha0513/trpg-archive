import { GlobalSearchClient } from "@/components/GlobalSearchClient";
import { getCurrentUser } from "@/lib/auth";
import { listVisibleCampaigns } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getCurrentUser();
  const campaigns = listVisibleCampaigns(user).map((c) => ({
    slug: c.slug,
    title: c.title,
  }));
  const params = await searchParams;

  return <GlobalSearchClient campaigns={campaigns} initialQuery={params.q || ""} />;
}
