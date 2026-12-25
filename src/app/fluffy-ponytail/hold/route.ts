import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer } from "@/lib/viewer";
import { CLASS_COOKIE, SERIES_SLUG, readClassCookie, createHold, promoteHolds, ensureSeries, hairCategoryId } from "@/lib/class-series";
import { abs } from "@/lib/public/site";

export const dynamic = "force-dynamic";

/**
 * Right after someone signs in or finishes creating their account: hold the Sunday they picked on the class page
 * (remembered in a cookie), then back to the class page. A full city's waitlist is joined here too.
 */
export async function GET() {
  const page = `/${SERIES_SLUG}`;
  const go = (q = "") => NextResponse.redirect(abs(`${page}${q}`));
  const viewer = await getViewer();
  const c = await readClassCookie();
  if (!viewer?.user || !c) return go();
  const jar = await cookies();
  jar.delete(CLASS_COOKIE);
  const type = viewer.user.accountType;
  if (c.w) {
    if (type === "professional" && c.c) {
      const cat = (await ensureSeries()).categoryId ?? (await hairCategoryId());
      if (cat) await (await import("@/lib/slots")).joinWaitlist(viewer.user.id, c.c, cat);
      return go("?waitlist=1");
    }
    return go();
  }
  if ((c.s === "student" && type !== "student") || (c.s === "pro" && type !== "professional")) return go(`?err=${encodeURIComponent(type === "student" ? "You're signed in as a student — choose Student." : type === "professional" ? "You're signed in as a professional — choose Professional." : "This class is for Nearest students and professionals.")}`);
  const r = await createHold({ userId: viewer.user.id, side: c.s, dateId: c.d, cityId: c.c ?? null });
  if ("error" in r) return go(`?err=${encodeURIComponent(r.error)}`);
  await promoteHolds(viewer.user.id); // already verified/approved → straight to "You can now sign up"
  return go("?held=1");
}
