import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer } from "@/lib/viewer";
import { CLASS_COOKIE, readClassCookie, createHold, promoteHolds, getSeries, hairCategoryId, classPath } from "@/lib/class-series";
import { abs } from "@/lib/public/site";

export const dynamic = "force-dynamic";

/**
 * Right after someone signs in or finishes creating their account: hold the date they picked on the class page
 * (remembered in a cookie), then back to the class page. A full city's waitlist is joined here too.
 */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const series = /^[a-z0-9-]{1,60}$/.test(slug) ? await getSeries(slug) : null;
  const viewer = await getViewer();
  const c = await readClassCookie();
  const page = series ? classPath(series, c?.s ?? (viewer?.user?.accountType === "student" ? "student" : null)) : "/";
  const go = (q = "") => NextResponse.redirect(abs(`${page}${q}`));
  if (!viewer?.user || !c || !series) return go();
  const jar = await cookies();
  jar.delete(CLASS_COOKIE);
  const type = viewer.user.accountType;
  if (c.w) {
    if (type === "professional" && c.c) {
      const cat = series.categoryId ?? series.categoryIds[0] ?? (await hairCategoryId());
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
