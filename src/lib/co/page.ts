import "server-only";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/admin";
import { currentCampaign, campaignsList } from "./admin";

/** Every Campaign Outreach admin page starts here: admin check + the campaign picked in the top switcher. */
export async function coPage() {
  const a = await requireAdmin();
  const picked = (await cookies()).get("co_c")?.value;
  const campaign = await currentCampaign(picked);
  const campaigns = await campaignsList();
  return { user: a.user, campaign, campaigns };
}
