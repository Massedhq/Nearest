import "server-only";
import { eq } from "drizzle-orm";
import { db, growthPartners } from "@/db";
import { getViewer } from "@/lib/viewer";
import { partnerForUser } from "./core";

/** The partner record a download is for: the signed-in partner's own, or any partner's for the main owner (?partner=). */
export async function downloadPartner(partnerParam: string | null) {
  const viewer = await getViewer();
  if (!viewer?.user) return null;
  if (partnerParam && viewer.admin) {
    const { isMainOwner } = await import("@/lib/admin");
    if (!(await isMainOwner(viewer.user.id)) || !/^[0-9a-f-]{36}$/.test(partnerParam)) return null;
    return (await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, partnerParam) })) ?? null;
  }
  return partnerForUser(viewer.user.id);
}
