"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, classDates, classHolds } from "@/db";
import { getViewer } from "@/lib/viewer";
import {
  CLASS_COOKIE, createHold, signUp, giveUp, bagCheckout, readyFor, citySpots, cityFromZip, proCityId, hairCategoryId, seriesById, classPath,
  sendGuardianWaiver, signGuardianWaiver, guardianWaiverByToken, type Side, type WaiverInput, type Series, eligibilityOf, modelProblem } from "@/lib/class-series";

export type RegisterState = { error?: string; full?: "city" | "date"; cityId?: number; cityName?: string; ok?: string };

const UUID = /^[0-9a-f-]{36}$/;

async function remember(v: { d: string; s: Side; c?: number | null; w?: boolean; slug?: string }) {
  (await cookies()).set(CLASS_COOKIE, encodeURIComponent(JSON.stringify(v)), { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 14 });
}

async function seriesOfDate(dateId: string) {
  const d = UUID.test(dateId) ? await db.query.classDates.findFirst({ where: eq(classDates.id, dateId) }) : null;
  return d ? { d, s: await seriesById(d.seriesId) } : null;
}

const limitCat = async (s: Series) => s.categoryId ?? s.categoryIds[0] ?? (await hairCategoryId());

/**
 * Register for a date. Signed out: we remember the date (cookie) and send them to the normal sign-up or sign-in;
 * their seat is held the moment their account exists (/class/<slug>/hold). Signed in: held now — or, when they're
 * already verified/approved, straight to the sign-up step (pros sign up right away; models sign the waiver first).
 */
export async function registerForClass(_: RegisterState, form: FormData): Promise<RegisterState> {
  const side: Side = form.get("side") === "pro" ? "pro" : "student";
  const dateId = String(form.get("dateId") ?? "");
  const found = await seriesOfDate(dateId);
  if (!found?.s) return { error: "Pick your date." };
  const series = found.s;
  if (series.status !== "published") return { error: "Registration isn't open yet." };
  const page = classPath(series, side);
  const zip = String(form.get("zip") ?? "").trim();
  const viewer = await getViewer();

  let cityId: number | null = null;
  if (side === "pro") {
    cityId = viewer?.user ? await proCityId(viewer.user.id) : null;
    if (!cityId) {
      const c = await cityFromZip(zip);
      if ("error" in c) return { error: c.error };
      cityId = c.id;
    }
    const cat = await limitCat(series);
    if (cat) {
      const s = await citySpots(cityId, cat, viewer?.user?.id ?? null);
      if (!s.mine && s.left <= 0) return { error: `All ${s.cap} First In spots in ${s.city} are taken, so we can't hold a class seat for this city right now.`, full: "city", cityId, cityName: s.city };
    }
  }

  if (!viewer?.user) {
    if (form.get("agree") !== "on") return { error: "Tick the box to show you understand how your spot is held." };
    await remember({ d: dateId, s: side, c: cityId, slug: series.slug });
    if (String(form.get("go") ?? "signup") === "signin") redirect(`/sign-in?redirect_url=${encodeURIComponent(`${page}/hold`)}`);
    if (side === "pro") redirect("/pro/sign-up");
    // Models: students sign up as students; non-students make the 18+ account (/join) and come straight back to hold.
    const e = eligibilityOf(series);
    const nonStudent = e === "nonstudents" || ((e === "everyone" || e === "students") && String(form.get("go")) === "join"); // students-first: non-students go on standby
    redirect(nonStudent ? `/join?next=${encodeURIComponent(`${page}/hold`)}` : "/sign-up");
  }

  const type = viewer.user.accountType;
  if (side === "student") { const why = modelProblem(series, type); if (why) return { error: why }; }
  if (side === "pro" && type !== "professional") return { error: type === "student" ? "You're signed in as a student — choose Student." : "This class is for Nearest students and professionals." };

  const ready = await readyFor(viewer.user.id, side);
  if (!ready && form.get("agree") !== "on") return { error: "Tick the box to show you understand how your spot is held." };
  const proNow = ready && side === "pro";
  if (proNow && form.get("consent") !== "on") return { error: "Tick the box to agree to the class rules." };
  const r = await createHold({ userId: viewer.user.id, side, dateId, cityId, signNow: proNow, readyNow: ready && side === "student" });
  if ("error" in r) return { error: r.error, full: r.full, cityId: r.city?.id, cityName: r.city?.name };
  if (proNow && form.get("bag") === "on") {
    const b = await bagCheckout(r.holdId, viewer.user.id);
    if ("url" in b) redirect(b.url);
  }
  revalidatePath(page);
  redirect(`${page}?done=1`);
}

const yn = (v: FormDataEntryValue | null) => (v === "yes" ? true : v === "no" ? false : null);

async function readWaiver(form: FormData): Promise<WaiverInput> {
  const h = await headers();
  return {
    serviceConsent: form.get("w_service") === "on", participationAck: form.get("w_participation") === "on",
    hasAllergies: yn(form.get("w_allergies")), allergies: String(form.get("w_allergy_text") ?? ""),
    photoOk: yn(form.get("w_photo")), videoOk: yn(form.get("w_video")), promoOk: yn(form.get("w_promo")),
    signature: String(form.get("w_signature") ?? ""),
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null, userAgent: h.get("user-agent"),
  };
}

/** After the "You can now sign up" email: the official sign-up (+ the waiver for models 18+, + optional bag for pros). */
export async function signUpForClass(_: RegisterState, form: FormData): Promise<RegisterState> {
  const viewer = await getViewer();
  if (!viewer?.user) redirect("/sign-in");
  const holdId = String(form.get("holdId") ?? "");
  if (!UUID.test(holdId)) return { error: "We couldn't find your spot." };
  const hold = await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) });
  const series = hold ? await seriesById(hold.seriesId) : null;
  const waiver = form.get("w_present") === "1" ? await readWaiver(form) : undefined;
  const r = await signUp({ holdId, userId: viewer.user.id, consent: form.get("consent") === "on", bag: form.get("bag") === "on", waiver });
  if ("error" in r) return { error: r.error };
  if (r.checkout) redirect(r.checkout);
  const page = series ? classPath(series, hold?.side) : "/";
  revalidatePath(page);
  redirect(`${page}?done=1`);
}

/** Pay for the class bag later (signed up, bag not paid yet). */
export async function payForBag(form: FormData) {
  const viewer = await getViewer();
  const holdId = String(form.get("holdId") ?? "");
  if (!viewer?.user || !UUID.test(holdId)) redirect("/");
  const b = await bagCheckout(holdId, viewer.user.id);
  if ("url" in b) redirect(b.url);
  const h = await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) });
  const s = h ? await seriesById(h.seriesId) : null;
  redirect(s ? classPath(s) : "/");
}

export async function giveUpSpot(form: FormData) {
  const viewer = await getViewer();
  const holdId = String(form.get("holdId") ?? "");
  const h = UUID.test(holdId) ? await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) }) : null;
  const s = h ? await seriesById(h.seriesId) : null;
  const page = s ? classPath(s, h?.side) : "/";
  if (viewer?.user && h && form.get("confirm") === "yes") await giveUp(holdId, viewer.user.id);
  revalidatePath(page);
  redirect(form.get("confirm") === "yes" ? `${page}?gaveup=1` : page);
}

/** Student: send the waiver email to their parent/guardian again (once every 5 minutes). */
export async function resendGuardianWaiver(form: FormData) {
  const viewer = await getViewer();
  const holdId = String(form.get("holdId") ?? "");
  const h = UUID.test(holdId) ? await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) }) : null;
  const s = h ? await seriesById(h.seriesId) : null;
  const page = s ? classPath(s, "student") : "/";
  if (!viewer?.user || !h || h.userId !== viewer.user.id) redirect(page);
  const w = await (await import("@/lib/class-series")).waiverFor(holdId);
  if (w?.sentAt && Date.now() - w.sentAt.getTime() < 5 * 60_000) redirect(`${page}?resent=wait`);
  await sendGuardianWaiver(holdId);
  redirect(`${page}?resent=1`);
}

/** A full city: join that city's normal waitlist (signed-out professionals create their account first). */
export async function joinCityWaitlist(form: FormData) {
  const cityId = Number(form.get("cityId"));
  const s = await seriesById(String(form.get("seriesId") ?? ""));
  const page = s ? classPath(s) : "/";
  if (!cityId || !s) redirect(page);
  const viewer = await getViewer();
  if (!viewer?.user) {
    await remember({ d: "", s: "pro", c: cityId, w: true, slug: s.slug });
    redirect("/pro/sign-up");
  }
  if (viewer.user.accountType === "professional") {
    const cat = await limitCat(s);
    if (cat) await (await import("@/lib/slots")).joinWaitlist(viewer.user.id, cityId, cat);
  }
  redirect(`${page}?waitlist=1`);
}

/** Live check on the class page after a professional types their ZIP: their city's First In spots. */
export async function checkClassCity(zip: string, seriesId: string): Promise<{ cityId?: number; city?: string; left?: number; cap?: number; mine?: boolean; error?: string }> {
  const c = await cityFromZip(String(zip).trim());
  if ("error" in c) return { error: c.error };
  const s = await seriesById(seriesId);
  const cat = s ? await limitCat(s) : await hairCategoryId();
  if (!cat) return { cityId: c.id, city: c.name };
  const viewer = await getViewer();
  const r = await citySpots(c.id, cat, viewer?.user?.accountType === "professional" ? viewer.user.id : null);
  return { cityId: c.id, city: r.city, left: r.left, cap: r.cap, mine: r.mine };
}

/** Public: a parent or legal guardian signs the class waiver from the emailed link (no account). */
export async function signWaiverAsGuardian(_: RegisterState, form: FormData): Promise<RegisterState> {
  const token = String(form.get("token") ?? "");
  const w = await readWaiver(form);
  const r = await signGuardianWaiver(token, w, {
    name: String(form.get("g_name") ?? ""), relationship: String(form.get("g_relationship") ?? ""),
    phone: String(form.get("g_phone") ?? ""), email: String(form.get("g_email") ?? ""),
  });
  if ("error" in r) return { error: r.error };
  const found = await guardianWaiverByToken(token);
  revalidatePath(`/class/waiver/${token}`);
  if (found) revalidatePath(classPath(found.s, "student"));
  return { ok: "Thank you — the waiver is signed. Your student is officially signed up for the class." };
}
