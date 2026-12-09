import { CampaignLibrary } from "@/components/CampaignLibrary";
import { getCurrentUser } from "@/lib/auth";
import { getSiteDescription } from "@/lib/config";
import { listVisibleCampaigns } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const campaigns = listVisibleCampaigns(user);

  return (
    <CampaignLibrary
      campaigns={campaigns}
      user={user}
      siteDescription={getSiteDescription()}
    />
  );
}
