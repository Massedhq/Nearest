"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/viewer";
import {
  CLASS_COOKIE, SERIES_SLUG, ensureSeries, createHold, signUp, giveUp, bagCheckout, readyFor, citySpots, cityFromZip, proCityId, hairCategoryId, type Side,
} from "@/lib/class-series";

export type RegisterState = { error?: string; full?: "city" | "date"; cityId?: number; cityName?: string };

const UUID = /^[0-9a-f-]{36}$/;
const page = `/${SERIES_SLUG}`;

async function remember(v: { d: string; s: Side; c?: number | null; w?: boolean }) {
  (await cookies()).set(CLASS_COOKIE, encodeURIComponent(JSON.stringify(v)), { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 14 });
}

/**
 * Register for a Sunday. Signed out: we remember the Sunday (cookie) and send them to the normal sign-up or sign-in;
 * their seat is held the moment their account exists (/fluffy-ponytail/hold). Signed in: held now — or, when they're
 * already verified/approved and ticked the class rules, officially signed up now.
 */
export async function registerForClass(_: RegisterState, form: FormData): Promise<RegisterState> {
  const series = await ensureSeries();
  if (series.status !== "published") return { error: "Registration isn't open yet." };
  const side: Side = form.get("side") === "pro" ? "pro" : "student";
  const dateId = String(form.get("dateId") ?? "");
  if (!UUID.test(dateId)) return { error: "Pick your Sunday." };
  const zip = String(form.get("zip") ?? "").trim();
  const viewer = await getViewer();

  // City (professionals): where they joined, else the ZIP they typed.
  let cityId: number | null = null;
  if (side === "pro") {
    cityId = viewer?.user ? await proCityId(viewer.user.id) : null;
    if (!cityId) {
      const c = await cityFromZip(zip);
      if ("error" in c) return { error: c.error };
      cityId = c.id;
    }
    const cat = series.categoryId ?? (await hairCategoryId());
    if (cat) {
      const s = await citySpots(cityId, cat, viewer?.user?.id ?? null);
      if (!s.mine && s.left <= 0) return { error: `All ${s.cap} First In spots in ${s.city} are taken, so we can't hold a class seat for this city right now.`, full: "city", cityId, cityName: s.city };
    }
  }

  if (!viewer?.user) {
    if (form.get("agree") !== "on") return { error: "Tick the box to show you understand how your spot is held." };
    await remember({ d: dateId, s: side, c: cityId });
    const go = String(form.get("go") ?? "signup");
    if (go === "signin") redirect(`/sign-in?redirect_url=${encodeURIComponent(`${page}/hold`)}`);
    redirect(side === "pro" ? "/pro/sign-up" : "/sign-up");
  }

  const type = viewer.user.accountType;
  if (side === "student" && type !== "student") return { error: type === "professional" ? "You're signed in as a professional — choose Professional." : "This class is for Nearest students and professionals." };
  if (side === "pro" && type !== "professional") return { error: type === "student" ? "You're signed in as a student — choose Student." : "This class is for Nearest students and professionals." };

  const ready = await readyFor(viewer.user.id, side);
  if (ready && form.get("consent") !== "on") return { error: "Tick the box to agree to the class rules and photos." };
  if (!ready && form.get("agree") !== "on") return { error: "Tick the box to show you understand how your spot is held." };
  const r = await createHold({ userId: viewer.user.id, side, dateId, cityId, signNow: ready });
  if ("error" in r) return { error: r.error, full: r.full, cityId: r.city?.id, cityName: r.city?.name };
  if (ready && side === "pro" && form.get("bag") === "on") {
    const b = await bagCheckout(r.holdId, viewer.user.id);
    if ("url" in b) redirect(b.url);
  }
  revalidatePath(page);
  redirect(`${page}?done=1`);
}

/** After the "You can now sign up" email: the official sign-up (+ optional bag for professionals). */
export async function signUpForClass(_: RegisterState, form: FormData): Promise<RegisterState> {
  const viewer = await getViewer();
  if (!viewer?.user) redirect(`/sign-in?redirect_url=${encodeURIComponent(`${page}/hold`)}`);
  const holdId = String(form.get("holdId") ?? "");
  if (!UUID.test(holdId)) return { error: "We couldn't find your spot." };
  const r = await signUp({ holdId, userId: viewer.user.id, consent: form.get("consent") === "on", bag: form.get("bag") === "on" });
  if ("error" in r) return { error: r.error };
  if (r.checkout) redirect(r.checkout);
  revalidatePath(page);
  redirect(`${page}?done=1`);
}

/** Pay for the class bag later (signed up, bag not paid yet). */
export async function payForBag(form: FormData) {
  const viewer = await getViewer();
  if (!viewer?.user) redirect(page);
  const holdId = String(form.get("holdId") ?? "");
  const b = UUID.test(holdId) ? await bagCheckout(holdId, viewer.user.id) : { error: "x" };
  redirect("url" in b ? b.url : page);
}

export async function giveUpSpot(form: FormData) {
  const viewer = await getViewer();
  if (!viewer?.user) redirect(page);
  const holdId = String(form.get("holdId") ?? "");
  if (UUID.test(holdId) && form.get("confirm") === "yes") await giveUp(holdId, viewer.user.id);
  revalidatePath(page);
  redirect(form.get("confirm") === "yes" ? `${page}?gaveup=1` : page);
}

/** A full city: join that city's normal waitlist (signed-out professionals create their account first). */
export async function joinCityWaitlist(form: FormData) {
  const cityId = Number(form.get("cityId"));
  if (!cityId) redirect(page);
  const viewer = await getViewer();
  if (!viewer?.user) {
    await remember({ d: "", s: "pro", c: cityId, w: true });
    redirect("/pro/sign-up");
  }
  if (viewer.user.accountType === "professional") {
    const cat = (await ensureSeries()).categoryId ?? (await hairCategoryId());
    if (cat) await (await import("@/lib/slots")).joinWaitlist(viewer.user.id, cityId, cat);
  }
  redirect(`${page}?waitlist=1`);
}

/** Live check on the class page after a professional types their ZIP: their city's First In spots. */
export async function checkClassCity(zip: string): Promise<{ cityId?: number; city?: string; left?: number; cap?: number; mine?: boolean; error?: string }> {
  const c = await cityFromZip(String(zip).trim());
  if ("error" in c) return { error: c.error };
  const cat = (await ensureSeries()).categoryId ?? (await hairCategoryId());
  if (!cat) return { cityId: c.id, city: c.name };
  const viewer = await getViewer();
  const s = await citySpots(c.id, cat, viewer?.user?.accountType === "professional" ? viewer.user.id : null);
  return { cityId: c.id, city: s.city, left: s.left, cap: s.cap, mine: s.mine };
}
