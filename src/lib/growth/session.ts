import "server-only";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { ensureGrowth, partnerForUser } from "./core";

/** Partner pages: signed in AND a Growth Partner record on this account. Partners only ever see their own records. */
export async function requirePartner() {
  const viewer = await getViewer();
  if (!viewer) redirect("/growth/login");
  if (!viewer.user) redirect("/growth/register");
  await ensureGrowth();
  const partner = await partnerForUser(viewer.user.id);
  if (!partner) redirect("/growth/register");
  return { viewer, user: viewer.user, partner };
}
