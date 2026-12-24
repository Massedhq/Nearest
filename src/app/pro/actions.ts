"use server";
import { cleanFits } from "@/lib/photo-fit";
import { redirect } from "next/navigation";
import { noteIfAssistant } from "@/lib/assistants";
import { revalidatePath } from "next/cache";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import {
  db, professionalProfiles, proServices, proHours, proBlocks, proOpenings, portfolioItems, categories, modelCalls, cities, cityCounties, bookings,
  partnerPages,
} from "@/db";
import { requirePro, setupSteps, nextStep, setupComplete } from "@/lib/pro";
import { getSettings } from "@/lib/settings";
import { chicagoNow, chicagoToUtc, toMinutes } from "@/lib/time";
import { geocode } from "@/lib/geo";
import { instagramHandle, tiktokHandle, facebookHandle, pinterestHandle } from "@/lib/social";
import { slugify, validSlug } from "@/lib/connections";
import { MAX_PRICE_DOLLARS } from "@/lib/pricing";
import type { FormState } from "@/components/ActionForm";
import { MAX_PHOTOS, MAX_VIDEOS, MAX_VIDEO_SECONDS, LOOK_MAX_PHOTOS, LOOK_VIDEO_SECONDS } from "@/lib/portfolio-limits";
import { proReadiness } from "@/lib/live-check";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const isEdit = (f: FormData) => f.get("edit") === "1";

async function done(userId: string, key: string, form: FormData): Promise<FormState> {
  revalidatePath("/pro", "layout");
  if (form.get("later") === "1") redirect("/pro/home?setup=saved"); // saved — finish the rest later
  if (isEdit(form)) return { ok: "Saved." };
  redirect(nextStep(await setupSteps(userId), key));
}

function blobUrlOk(url: string, userId: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".public.blob.vercel-storage.com") && u.pathname.startsWith(`/pros/${userId}/`);
  } catch {
    return false;
  }
}

// ---------- Profile ----------
export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const businessName = str(form, "businessName", 80);
  const displayName = str(form, "displayName", 60);
  if (form.get("later") !== "1" && !displayName) return { error: "Add your name the way clients will see it." };
  const bio = str(form, "bio", 1200);
  const yearsRaw = str(form, "years", 3);
  const years = yearsRaw ? Number(yearsRaw) : null;
  const igRaw = str(form, "instagram", 200), ttRaw = str(form, "tiktok", 200), fbRaw = str(form, "facebook", 300), pinRaw = str(form, "pinterest", 300);
  const slugRaw = str(form, "slug", 40).toLowerCase().replace(/^pro-/, "");
  if (slugRaw) {
    const slug = slugify(slugRaw);
    if (!validSlug(slug)) return { error: "Booking link: use 3–30 letters, numbers or dashes." };
    const taken = await db.query.professionalProfiles.findFirst({ where: and(eq(professionalProfiles.slug, slug), sql`${professionalProfiles.userId} <> ${user.id}`) });
    if (taken) return { error: `usenearest.com/pro-${slug} is taken. Try another.` };
    await db.update(professionalProfiles).set({ slug }).where(eq(professionalProfiles.userId, user.id));
  }
  const instagram = instagramHandle(igRaw);
  const tiktok = tiktokHandle(ttRaw);
  if (igRaw && !instagram) return { error: "Instagram: enter your @handle or paste your profile link (not a post)." };
  if (ttRaw && !tiktok) return { error: "TikTok: enter your @handle or paste your profile link." };
  const facebook = facebookHandle(fbRaw);
  if (fbRaw && !facebook) return { error: "Facebook: paste the link to your page or profile (not a post or group)." };
  const pinterest = pinterestHandle(pinRaw);
  if (pinRaw && !pinterest) return { error: "Pinterest: paste your full pinterest.com profile link (not a pin, board or pin.it link)." };
  if (!businessName) return { error: "Add your business or professional name." };
  // The legal name on the account must be a person's name — never the business name or built from it.
  const legalProblem = (await import("@/lib/legal-name")).legalNameProblem(user.firstName ?? "", user.lastName ?? "", businessName);
  if (legalProblem) return { error: `${legalProblem} Your account's legal name is "${[user.firstName, user.lastName].filter(Boolean).join(" ")}". If that isn't the name on your government ID, email support@usenearest.com and we'll correct it. If it is, choose a business name that isn't made from it.` };
  if (!bio) return { error: "Tell customers a little about your work." };
  if (years !== null && (!Number.isInteger(years) || years < 0 || years > 70)) return { error: "Years of experience should be a whole number." };
  await db
    .update(professionalProfiles)
    .set({ displayName: displayName || null, businessName, bio, yearsExperience: years, instagram, tiktok, facebook, pinterest, website: null, showInstagram: form.get("showInstagram") === "on" })
    .where(eq(professionalProfiles.userId, user.id));
  return done(user.id, "profile", form);
}

/** The business logo (separate from the photo of the professional). */
export async function saveLogo(urls: string[]): Promise<{ error?: string }> {
  const { user } = await requirePro();
  const url = urls[0];
  if (!url || !blobUrlOk(url, user.id)) return { error: "Upload didn't complete. Try again." };
  await db.update(professionalProfiles).set({ logoUrl: url }).where(eq(professionalProfiles.userId, user.id));
  revalidatePath("/pro", "layout");
  return {};
}

export async function saveAvatar(urls: string[]): Promise<{ error?: string }> {
  const { user } = await requirePro();
  const url = urls[0];
  if (!url || !blobUrlOk(url, user.id)) return { error: "Upload didn't complete. Try again." };
  await db.update(professionalProfiles).set({ photoUrl: url }).where(eq(professionalProfiles.userId, user.id));
  revalidatePath("/pro", "layout");
  return {};
}

// ---------- Services ----------
type Row = { categoryId: number; name: string; price: string; duration: string; adultsOnly?: boolean; forKids?: boolean; photo?: string | null; video?: string | null; videoSec?: number | null; addFee?: boolean; addons?: unknown; showOn?: string; partnerPrice?: string };

export async function saveServices(_: FormState, form: FormData): Promise<FormState> {
  const { user, profile } = await requirePro({ assistant: true });
  await noteIfAssistant("services_saved");
  let rows: Row[];
  try {
    rows = JSON.parse(String(form.get("payload") ?? "[]"));
  } catch {
    return { error: "Something went wrong reading your services. Try again." };
  }
  if (form.get("later") === "1") {
    // Save & finish later: keep exactly what they typed, even half-finished rows, and come back to it.
    await db.update(professionalProfiles).set({ servicesDraft: rows.slice(0, 200) }).where(eq(professionalProfiles.userId, user.id));
    revalidatePath("/pro", "layout");
    redirect("/pro/home?setup=saved");
  }
  const cleaned = rows.filter((r) => r.name.trim() || r.price.trim());
  if (!cleaned.length) return { error: "Add at least one service with a price." };
  const validCats = new Set((await db.select({ id: categories.id }).from(categories).where(eq(categories.active, true))).map((c) => c.id));
  const fee = Math.max(0, Number((await getSettings())["fees.service_fee_cents"] ?? 500)); // Nearest service fee per service
  // Partners have no $150 cap (2026-11-09): services over $150 show only on their partner page, never to students.
  const sides = await (await import("@/lib/partner-booking")).partnerSides(user.id);
  const partner = sides.partner;
  // 360° service videos already on this menu (checked when they were uploaded); a new one is checked again here.
  const oldVideos = new Map((await db.select({ url: proServices.videoUrl, sec: proServices.videoSec }).from(proServices).where(eq(proServices.userId, user.id))).filter((v) => v.url).map((v) => [v.url!, v.sec]));
  const values = [];
  for (const [i, r] of cleaned.entries()) {
    const name = r.name.trim().slice(0, 80);
    const price = Number(String(r.price).replace(/[$,\s]/g, ""));
    const duration = Number(r.duration);
    if (!name) return { error: "Every service needs a name." };
    if (!validCats.has(Number(r.categoryId))) return { error: "Pick a category for every service." };
    if (!Number.isFinite(price) || price <= 0) return { error: `Enter a price for ${name}.` };
    // The pro enters their price; the booking fee is always added on top, so students see their price + the fee.
    const addFee = true;
    const proCents = Math.round(price * 100);
    const studentCents = addFee ? proCents + fee : proCents;
    if (!partner && studentCents > MAX_PRICE_DOLLARS * 100) return { error: `Students can't be charged more than $${MAX_PRICE_DOLLARS} per service — ${name} would be $${(studentCents / 100).toFixed(2).replace(/\.00$/, "")}${addFee ? " with the service fee" : ""}.` };
    if (!Number.isInteger(duration) || duration < 10 || duration > 600) return { error: `Enter ${name}'s length in minutes (10–600).` };
    const photo = typeof r.photo === "string" && blobUrlOk(r.photo, user.id) ? r.photo : null; // optional photo of this service
    // Optional 360° video of this service (up to LOOK_VIDEO_SECONDS).
    let videoUrl: string | null = null, videoSec: number | null = null;
    if (typeof r.video === "string" && r.video && blobUrlOk(r.video, user.id) && new URL(r.video).pathname.startsWith(`/pros/${user.id}/look-video/`)) {
      if (oldVideos.has(r.video)) { videoUrl = r.video; videoSec = oldVideos.get(r.video) ?? null; }
      else {
        const secs = await (await import("@/lib/video-length")).videoSeconds(r.video);
        if (secs === null) return { error: `We couldn't read the video for ${name}. Try an MP4 or a video straight from your phone's camera.` };
        if (secs > LOOK_VIDEO_SECONDS + 0.5) return { error: `${name}'s video is ${Math.round(secs)} seconds. It can be up to ${LOOK_VIDEO_SECONDS} seconds.` };
        videoUrl = r.video; videoSec = Math.round(secs * 10) / 10;
      }
    }
    // Optional add-ons: the service + any add-on must stay within the $150 student limit.
    const addons = (await import("@/lib/addons")).cleanAddons(r.addons, name, studentCents, partner);
    if ("error" in addons) return { error: addons.error };
    // Where it shows (partners on both sides pick; over $150 is partner side only) and an optional partner-page price.
    let showOn = "both";
    let partnerProPriceCents: number | null = null;
    if (partner) {
      showOn = studentCents > MAX_PRICE_DOLLARS * 100 ? "partner" : sides.bothSides && ["student", "partner"].includes(String(r.showOn)) ? String(r.showOn) : "both";
      const pp = Number(String(r.partnerPrice ?? "").replace(/[$,\s]/g, ""));
      if (sides.bothSides && showOn !== "student" && studentCents <= MAX_PRICE_DOLLARS * 100 && String(r.partnerPrice ?? "").trim()) {
        if (!Number.isFinite(pp) || pp <= 0) return { error: `Enter a partner page price for ${name}, or leave it empty.` };
        partnerProPriceCents = Math.round(pp * 100);
      }
    }
    values.push({ userId: user.id, categoryId: Number(r.categoryId), name, priceCents: studentCents, proPriceCents: addFee ? proCents : proCents - fee, serviceFeeCents: fee, feeAdded: addFee, durationMin: duration, sort: i, adultsOnly: Boolean(r.adultsOnly), forKids: Boolean(r.forKids) && !r.adultsOnly, photoUrl: photo, videoUrl, videoSec, addons,
      showOn, partnerProPriceCents, partnerPriceCents: partnerProPriceCents == null ? null : partnerProPriceCents + fee });
  }
  // Spots are limited per city, per category — nobody can add a category that's full where they work.
  const full = await (await import("@/lib/slots")).wouldOverfill(profile, profile.cityId ?? profile.slotCityId, values.map((v) => v.categoryId));
  if (full) return { error: full };
  // Remember which service each portfolio photo was tagged with (by name) so editing the menu keeps "Book this look".
  // Partner page top services are saved by service id — remember them by name too, so saving the menu never drops them.
  const topPage = await db.query.partnerPages.findFirst({ where: eq(partnerPages.userId, user.id), columns: { topServiceIds: true } });
  const topNames = topPage?.topServiceIds.length ? (await db.select({ id: proServices.id, name: proServices.name }).from(proServices).where(inArray(proServices.id, topPage.topServiceIds))) : [];
  const tagged = await db.select({ photoId: portfolioItems.id, name: proServices.name }).from(portfolioItems)
    .innerJoin(proServices, eq(proServices.id, portfolioItems.serviceId)).where(eq(portfolioItems.userId, user.id));
  // Previous prices, so price changes can be recorded for Nearest's internal pricing report (no effect on the pro).
  const before = await db.select({ name: proServices.name, priceCents: proServices.priceCents }).from(proServices).where(eq(proServices.userId, user.id));
  // Replace the whole menu. (Later phases keep old rows once bookings reference them.)
  await db.delete(proServices).where(eq(proServices.userId, user.id));
  const inserted = await db.insert(proServices).values(values).returning();
  try {
    const { logActivity } = await import("@/lib/log");
    const old = new Map(before.map((b) => [b.name.trim().toLowerCase(), b.priceCents]));
    for (const n of inserted) {
      const was = old.get(n.name.trim().toLowerCase());
      if (was != null && was !== n.priceCents) await logActivity({ actorUserId: user.id, action: "service.price_changed", targetType: "pro_service", targetId: n.id, before: { priceCents: was }, after: { name: n.name, priceCents: n.priceCents, categoryId: n.categoryId } });
    }
  } catch { /* reporting only — never blocks saving the menu */ }
  for (const t of tagged) {
    const same = inserted.find((x) => x.name.trim().toLowerCase() === t.name.trim().toLowerCase());
    if (same) await db.update(portfolioItems).set({ serviceId: same.id }).where(eq(portfolioItems.id, t.photoId));
  }
  if (topPage && topNames.length) {
    const byName = (n: string) => inserted.find((x) => x.name.trim().toLowerCase() === n.trim().toLowerCase())?.id;
    const ids = topPage.topServiceIds.map((old) => topNames.find((t) => t.id === old)).filter(Boolean).map((t) => byName(t!.name)).filter((x): x is string => Boolean(x));
    await db.update(partnerPages).set({ topServiceIds: [...new Set(ids)] }).where(eq(partnerPages.userId, user.id));
  }
  await db.update(professionalProfiles).set({ servicesDraft: null }).where(eq(professionalProfiles.userId, user.id));
  return done(user.id, "services", form);
}

// ---------- Credentials ----------
/** Professional status — one self-reported value for the whole account. No details, no review. */
export async function saveProfessionalStatus(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const v = str(form, "professionalStatus", 30);
  if (!["licensed", "license_pending", "currently_enrolled", "self_taught"].includes(v)) {
    if (form.get("later") === "1") return done(user.id, "credentials", form);
    return { error: "Choose the option that best describes you." };
  }
  await db.update(professionalProfiles).set({ professionalStatus: v }).where(eq(professionalProfiles.userId, user.id));
  return done(user.id, "credentials", form);
}

// ---------- Location ----------
export async function saveLocation(_: FormState, form: FormData): Promise<FormState> {
  const { user, profile, building } = await requirePro();
  const cityId = Number(form.get("cityId"));
  const zip = str(form, "zip", 10);
  const addressLine = str(form, "address", 160);
  const addressUnit = str(form, "unit", 40) || null;
  const mode = str(form, "mode", 20) as "come_to_me" | "travel" | "both";
  const radius = Number(form.get("radius") || 0);
  if (!cityId) return { error: "Choose your city." };
  if (!/^\d{5}$/.test(zip)) return { error: "Enter a 5-digit ZIP code." };
  if (!["come_to_me", "travel", "both"].includes(mode)) return { error: "Choose how you provide services." };
  // An owner building the profile may leave the street blank — the professional adds it when they sign in.
  if (mode !== "travel" && !addressLine && !building) return { error: "Add the address where customers come to you. It stays private." };
  if (mode !== "come_to_me" && !(radius > 0 && radius <= 50)) return { error: "Choose how far you'll travel." };
  const feeRaw = str(form, "travelFee", 8).replace(/[$,\s]/g, "");
  const travelFee = mode === "come_to_me" ? null : Number(feeRaw || "35");
  if (travelFee !== null && (!Number.isFinite(travelFee) || travelFee < 35 || travelFee > 55)) return { error: "Travel fee must be between $35 and $55." };
  const link = await db.query.cityCounties.findFirst({ where: eq(cityCounties.cityId, cityId) });
  const city = await db.query.cities.findFirst({ where: eq(cities.id, cityId) });
  if (!city) return { error: "Choose your city." };
  // Moving to a different city: every category they offer (and the one they joined under) must have room there.
  if (cityId !== profile.cityId) {
    const mine = await db.select({ c: proServices.categoryId }).from(proServices).where(and(eq(proServices.userId, user.id), eq(proServices.active, true)));
    const cats = [...mine.map((m) => m.c), ...(profile.slotCategoryId ? [profile.slotCategoryId] : [])];
    const full = await (await import("@/lib/slots")).wouldOverfill({ ...profile, cityId: null, slotCityId: null }, cityId, cats);
    if (full) {
      // Active members who move can ask for a transfer instead of being blocked — an owner approves it.
      const active = ["active", "trialing", "past_due"].includes(profile.subscriptionStatus ?? "") || Boolean(profile.cardSavedAt);
      if (!active || !profile.cityId) return { error: full };
      const point = addressLine ? await geocode(addressLine, city.name, zip, city.state) : null;
      const payload = { cityId, countyId: link?.countyId ?? null, zip, addressLine: addressLine || null, addressUnit, lat: point?.lat ?? null, lng: point?.lng ?? null, serviceMode: mode, travelFeeCents: travelFee === null ? null : Math.round(travelFee * 100), travelRadiusMi: mode === "come_to_me" ? null : radius };
      const { proTransfers } = await import("@/db");
      await db.update(proTransfers).set({ status: "cancelled" }).where(and(eq(proTransfers.userId, user.id), eq(proTransfers.status, "pending")));
      await db.insert(proTransfers).values({ userId: user.id, fromCityId: profile.cityId, toCityId: cityId, payload, note: str(form, "transferNote", 300) || null });
      revalidatePath("/pro", "layout");
      return { ok: `${city.name} is full in your category, so we sent Nearest a transfer request. You'll stay listed where you are until it's approved — we'll let you know.` };
    }
  }
  const point = addressLine ? await geocode(addressLine, city.name, zip, city.state) : null;
  await db
    .update(professionalProfiles)
    .set({ cityId, ...(profile.slotCityId ? { slotCityId: cityId } : {}), countyId: link?.countyId ?? null, zip, addressLine: addressLine || null, addressUnit, lat: point?.lat ?? null, lng: point?.lng ?? null, serviceMode: mode, travelFeeCents: travelFee === null ? null : Math.round(travelFee * 100), travelRadiusMi: mode === "come_to_me" ? null : radius })
    .where(eq(professionalProfiles.userId, user.id));
  if (addressLine && !point && isEdit(form)) return { ok: "Saved. We couldn't map this address — double-check the street and ZIP so check-in works." };
  return done(user.id, "location", form);
}

// ---------- Hours ----------
export async function saveHours(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  // Regular hours, after-school hours, or both — only the chosen schedule(s) are saved.
  const mode = String(form.get("hoursMode") ?? "");
  if (!["regular", "after_school", "both"].includes(mode)) return { error: "Choose regular hours, after-school hours, or both." };
  const kinds = mode === "both" ? (["regular", "after_school"] as const) : ([mode] as ["regular"] | ["after_school"]);
  const rows: { userId: string; kind: "regular" | "after_school"; weekday: number; startTime: string; endTime: string }[] = [];
  for (const kind of kinds) {
    for (let d = 0; d < 7; d++) {
      if (form.get(`${kind}_${d}_on`) !== "on") continue;
      const s = str(form, `${kind}_${d}_start`, 5);
      const e = str(form, `${kind}_${d}_end`, 5);
      if (!/^\d{2}:\d{2}$/.test(s) || !/^\d{2}:\d{2}$/.test(e) || toMinutes(e) <= toMinutes(s)) {
        return { error: "Each open day needs an end time after its start time." };
      }
      rows.push({ userId: user.id, kind, weekday: d, startTime: s, endTime: e });
    }
  }
  if (kinds.includes("regular" as never) && !rows.some((r) => r.kind === "regular")) return { error: "Open at least one day in your regular hours." };
  if (kinds.includes("after_school" as never) && !rows.some((r) => r.kind === "after_school")) return { error: "Check at least one weekday for after-school hours." };
  const afterSchool = rows.some((r) => r.kind === "after_school");
  await db.delete(proHours).where(eq(proHours.userId, user.id));
  await db.insert(proHours).values(rows);
  await db.update(professionalProfiles).set({ acceptsAfterSchool: afterSchool }).where(eq(professionalProfiles.userId, user.id));
  return done(user.id, "hours", form);
}

// ---------- Communication ----------
export async function saveCommunication(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const languages = form.getAll("languages").map(String).filter(Boolean).slice(0, 10);
  const other = str(form, "otherLanguage", 40);
  if (other) languages.push(other);
  const asl = str(form, "asl", 20) as "none" | "basic" | "conversational" | "fluent";
  if (!["none", "basic", "conversational", "fluent"].includes(asl)) return { error: "Choose your ASL level (or None)." };
  if (asl !== "none" && !languages.includes("ASL")) languages.push("ASL");
  if (!languages.length) return { error: "Choose at least one way you communicate." };
  await db
    .update(professionalProfiles)
    .set({ languages, aslLevel: asl, textCommunication: form.get("text") === "on" })
    .where(eq(professionalProfiles.userId, user.id));
  return done(user.id, "communication", form);
}

// ---------- Portfolio ----------
const MAX_PORTFOLIO = MAX_PHOTOS; // also shown on the Portfolio screen

export async function addPortfolio(urls: string[]): Promise<{ error?: string }> {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("photos_added");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(portfolioItems).where(and(eq(portfolioItems.userId, user.id), eq(portfolioItems.kind, "image")));
  const room = MAX_PORTFOLIO - n;
  if (room <= 0) return { error: `You can show up to ${MAX_PORTFOLIO} photos. Remove one to add another.` };
  const valid = urls.filter((u) => blobUrlOk(u, user.id));
  if (!valid.length) return { error: "Upload didn't complete. Try again." };
  const ok = valid.slice(0, room);
  await db.insert(portfolioItems).values(ok.map((url, i) => ({ userId: user.id, url, sort: Date.now() % 1_000_000 + i })));
  revalidatePath("/pro", "layout");
  revalidatePath(`/p/${user.id}`);
  if (valid.length > room) return { error: `Added ${ok.length}. You can show up to ${MAX_PORTFOLIO} photos, so ${valid.length - room} weren't added.` };
  return {};
}

/** Add a portfolio video. Its length is read from the file itself on the server — over 15 seconds is deleted and refused. */
export async function addPortfolioVideo(url: string): Promise<{ error?: string }> {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("video_added");
  if (!url || !blobUrlOk(url, user.id) || !new URL(url).pathname.startsWith(`/pros/${user.id}/portfolio-video/`)) return { error: "Upload didn't complete. Try again." };
  const discard = async () => { try { const { del } = await import("@vercel/blob"); await del(url); } catch (e) { console.error(e); } };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(portfolioItems).where(and(eq(portfolioItems.userId, user.id), eq(portfolioItems.kind, "video")));
  if (n >= MAX_VIDEOS) { await discard(); return { error: `You can show up to ${MAX_VIDEOS} videos. Remove one to add another.` }; }
  const { videoSeconds } = await import("@/lib/video-length");
  const secs = await videoSeconds(url);
  if (secs === null) { await discard(); return { error: "We couldn't read this video. Try an MP4 or a video straight from your phone's camera." }; }
  if (secs > MAX_VIDEO_SECONDS + 0.5) { await discard(); return { error: `This video is ${Math.round(secs)} seconds. Videos can be up to ${MAX_VIDEO_SECONDS} seconds — trim it and try again.` }; }
  await db.insert(portfolioItems).values({ userId: user.id, url, kind: "video", durationSec: Math.round(secs * 10) / 10, sort: Date.now() % 1_000_000 });
  revalidatePath("/pro", "layout");
  revalidatePath(`/p/${user.id}`);
  return {};
}

// ---------- One look: more photos + a 360° video of the same look (2026-11-09) ----------
async function myPhoto(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return (await db.query.portfolioItems.findFirst({ where: and(eq(portfolioItems.id, id), eq(portfolioItems.userId, userId), eq(portfolioItems.kind, "image")) })) ?? null;
}
const lookRefresh = (userId: string) => { revalidatePath("/pro", "layout"); revalidatePath(`/p/${userId}`); };

/** Add more photos of the same look (front, side, back…) — up to LOOK_MAX_PHOTOS in all, counting the main photo. */
export async function addLookPhotos(itemId: string, urls: string[]): Promise<{ error?: string }> {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("look_updated");
  const it = await myPhoto(user.id, itemId);
  if (!it) return { error: "That photo isn't in your portfolio anymore." };
  const room = LOOK_MAX_PHOTOS - 1 - it.lookPhotos.length;
  if (room <= 0) return { error: `A look can have up to ${LOOK_MAX_PHOTOS} photos. Remove one to add another.` };
  const valid = urls.filter((u) => blobUrlOk(u, user.id) && new URL(u).pathname.startsWith(`/pros/${user.id}/look-photo/`));
  if (!valid.length) return { error: "Upload didn't complete. Try again." };
  await db.update(portfolioItems).set({ lookPhotos: [...it.lookPhotos, ...valid.slice(0, room)] }).where(eq(portfolioItems.id, it.id));
  lookRefresh(user.id);
  return valid.length > room ? { error: `Added ${room}. A look can have up to ${LOOK_MAX_PHOTOS} photos.` } : {};
}

export async function removeLookPhoto(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("look_updated");
  const it = await myPhoto(user.id, String(form.get("id")));
  const url = String(form.get("url") ?? "");
  if (!it || !it.lookPhotos.includes(url)) return;
  await db.update(portfolioItems).set({ lookPhotos: it.lookPhotos.filter((u) => u !== url) }).where(eq(portfolioItems.id, it.id));
  try { const { del } = await import("@vercel/blob"); await del(url); } catch (e) { console.error(e); }
  lookRefresh(user.id);
}

/** Add (or replace) the 360° video of a look. Its length is read from the file on the server — over 60 seconds is deleted and refused. */
export async function addLookVideo(itemId: string, url: string): Promise<{ error?: string }> {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("look_updated");
  const discard = async (u: string) => { try { const { del } = await import("@vercel/blob"); await del(u); } catch (e) { console.error(e); } };
  if (!url || !blobUrlOk(url, user.id) || !new URL(url).pathname.startsWith(`/pros/${user.id}/look-video/`)) return { error: "Upload didn't complete. Try again." };
  const it = await myPhoto(user.id, itemId);
  if (!it) { await discard(url); return { error: "That photo isn't in your portfolio anymore." }; }
  const { videoSeconds } = await import("@/lib/video-length");
  const secs = await videoSeconds(url);
  if (secs === null) { await discard(url); return { error: "We couldn't read this video. Try an MP4 or a video straight from your phone's camera." }; }
  if (secs > LOOK_VIDEO_SECONDS + 0.5) { await discard(url); return { error: `This video is ${Math.round(secs)} seconds. A look video can be up to ${LOOK_VIDEO_SECONDS} seconds — trim it and try again.` }; }
  await db.update(portfolioItems).set({ lookVideoUrl: url, lookVideoSec: Math.round(secs * 10) / 10 }).where(eq(portfolioItems.id, it.id));
  if (it.lookVideoUrl && it.lookVideoUrl !== url) await discard(it.lookVideoUrl);
  lookRefresh(user.id);
  return {};
}

export async function removeLookVideo(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("look_updated");
  const it = await myPhoto(user.id, String(form.get("id")));
  if (!it?.lookVideoUrl) return;
  await db.update(portfolioItems).set({ lookVideoUrl: null, lookVideoSec: null }).where(eq(portfolioItems.id, it.id));
  try { const { del } = await import("@vercel/blob"); await del(it.lookVideoUrl); } catch (e) { console.error(e); }
  lookRefresh(user.id);
}

/** Tag a photo with the service it shows (or clear it) — used for "Book this look". */
export async function setPortfolioService(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("photo_tagged");
  const id = String(form.get("id"));
  const serviceId = String(form.get("serviceId") ?? "") || null;
  if (serviceId) {
    const svc = await db.query.proServices.findFirst({ where: and(eq(proServices.id, serviceId), eq(proServices.userId, user.id)) });
    if (!svc) return;
  }
  await db.update(portfolioItems).set({ serviceId }).where(and(eq(portfolioItems.id, id), eq(portfolioItems.userId, user.id)));
  revalidatePath("/pro", "layout");
  revalidatePath(`/p/${user.id}`);
}

export async function removePortfolio(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("photo_removed");
  const [gone] = await db.delete(portfolioItems).where(and(eq(portfolioItems.id, String(form.get("id"))), eq(portfolioItems.userId, user.id))).returning();
  // Videos are large: delete the file too (photos can be shared with client photos, so they stay).
  if (gone?.kind === "video") { try { const { del } = await import("@vercel/blob"); await del(gone.url); } catch (e) { console.error(e); } }
  // The look's extra photos and 360° video go with it.
  if (gone && (gone.lookPhotos.length || gone.lookVideoUrl)) { try { const { del } = await import("@vercel/blob"); await del([...gone.lookPhotos, ...(gone.lookVideoUrl ? [gone.lookVideoUrl] : [])]); } catch (e) { console.error(e); } }
  revalidatePath("/pro", "layout");
  revalidatePath(`/p/${user.id}`);
}

export async function toggleFeatured(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("photo_featured");
  const id = String(form.get("id"));
  const item = await db.query.portfolioItems.findFirst({ where: and(eq(portfolioItems.id, id), eq(portfolioItems.userId, user.id)) });
  if (!item) return;
  if (!item.featured) {
    const featured = await db.select({ id: portfolioItems.id }).from(portfolioItems).where(and(eq(portfolioItems.userId, user.id), eq(portfolioItems.featured, true)));
    if (featured.length >= 3) return;
  }
  await db.update(portfolioItems).set({ featured: !item.featured }).where(eq(portfolioItems.id, id));
  revalidatePath("/pro", "layout");
}

export async function finishPortfolio(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro({ assistant: true });
  return done(user.id, "portfolio", form);
}

// ---------- Submit for review ----------
export async function submitForReview(_: FormState, form: FormData): Promise<FormState> {
  const { user, profile, viewer } = await requirePro({ self: true });
  if (profile.reviewStatus === "approved") return { ok: "You're already approved." };
  if (!setupComplete(await setupSteps(user.id))) return { error: "Finish the remaining setup steps first." };
  if (profile.serviceMode !== "travel" && !profile.addressLine) return { error: "Add the street address where customers come to you on the Location step (it stays private)." };
  // Professional Protection is optional: saved when answered, never required to submit.
  const protection = (await import("@/lib/insurance")).readProtection(form);
  if (protection && "error" in protection) return { error: protection.error };
  // First submit: accept the Professional Terms and join — their spot and membership rate are set now (no payment).
  if (!profile.entryPaidAt && viewer.admin?.role !== "OWNER") {
    const { PRO_TERMS_VERSION } = await import("@/lib/pro-terms");
    if (form.get("acceptTerms") !== "on" || String(form.get("termsVersion")) !== PRO_TERMS_VERSION) return { error: "Scroll through and accept the Professional Terms to submit." };
    if (form.get("inviteReward") !== "on") return { error: "Please agree to honor the $5 student invite reward." };
    // The one free service (given once, to a student with a Nearest Free Card) — agreed here; the service can be chosen later.
    if (form.get("campaignAgree") !== "on") return { error: "Please agree to give your one free service." };
    const freeChoice = await (await import("@/lib/campaign-pro")).readChoice(user.id, form);
    if ("error" in freeChoice) return { error: freeChoice.error };
    const { enrollmentQuote } = await import("@/lib/enroll");
    const q = await enrollmentQuote(profile);
    if (!q.ok) return { error: q.reason };
    const { headers } = await import("next/headers");
    const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null;
    const { isNull } = await import("drizzle-orm");
    const [row] = await db.update(professionalProfiles).set({
      entryType: q.type, monthlyRateCents: q.cents, entryPaidAt: new Date(), cohort: q.type === "FIRST_IN" ? "FOUNDING" : "SECOND", entryHoldUntil: null,
      slotCityId: q.cityId, slotCategoryId: q.categoryId,
      proTermsVersion: PRO_TERMS_VERSION, proTermsAcceptedAt: new Date(), proTermsIp: ip,
    }).where(and(eq(professionalProfiles.userId, user.id), isNull(professionalProfiles.entryPaidAt))).returning();
    if (row) {
      await (await import("@/lib/campaign-pro")).saveAgreement(user.id, freeChoice);
      const { logActivity } = await import("@/lib/log");
      await logActivity({ actorUserId: user.id, action: "pro.enrolled", targetType: "professional", targetId: user.id, after: { entryType: q.type, rateCents: q.cents, termsVersion: PRO_TERMS_VERSION, ip } });
      try { await (await import("@/lib/outreach")).checkCapacity(row.slotCityId, row.slotCategoryId); } catch (e) { console.error(e); }
    }
  }
  await db
    .update(professionalProfiles)
    .set({ reviewStatus: "submitted", submittedAt: new Date(), reviewNote: null,
      ...(protection && !("error" in protection) ? { insuranceChoice: protection.choice, insuranceInterest: protection.interest, insuranceChoiceAt: new Date() } : {}) })
    .where(eq(professionalProfiles.userId, user.id));
  try { await (await import("@/lib/outreach")).onProProfileSubmitted(user.id); } catch (e) { console.error("outreach submitted", e); }
  revalidatePath("/pro", "layout");
  redirect("/pro/home");
}

// ---------- Available Today ----------
export async function saveOpenings(_: FormState, form: FormData): Promise<FormState> {
  const { user, profile } = await requirePro();
  if (profile.reviewStatus !== "approved") return { error: "Openings go live after your profile is approved." };
  if (profile.vacationMode) return { error: "Turn off vacation mode to post openings." };
  const s = await getSettings();
  const now = chicagoNow();
  const cutoff = toMinutes(String(s["booking.same_day_cutoff"]));
  if (now.minutes >= cutoff) return { error: "Same-day booking is closed for today. You can post openings again tomorrow morning." };
  const minStart = now.minutes + Number(s["booking.same_day_min_notice_hours"]) * 60;
  const times = form.getAll("slot").map(String).filter((t) => /^\d{2}:\d{2}$/.test(t));
  const bad = times.find((t) => toMinutes(t) < minStart);
  if (bad) return { error: "Some times are too soon. Same-day openings must start at least 4 hours from now." };
  await db.delete(proOpenings).where(and(eq(proOpenings.userId, user.id), eq(proOpenings.day, now.date)));
  if (times.length) await db.insert(proOpenings).values(times.map((t) => ({ userId: user.id, day: now.date, startTime: t })));
  revalidatePath("/pro", "layout");
  return { ok: times.length ? `Published ${times.length} opening${times.length === 1 ? "" : "s"} for today.` : "Openings cleared for today." };
}

// ---------- Model calls ----------
/**
 * Model Call fields shared by create + edit (2026-11-20, owner): 1–3 inspiration photos required, optional video ≤ 60 s,
 * where it shows (partners: student / partner / both), student price (≤ $150 with the fee) and public price (no cap),
 * and pay in full or a deposit to book (rest paid to the pro at the appointment).
 */
async function modelCallFields(userId: string, form: FormData, opts: { spotsTaken?: number } = {}) {
  const { MC_MIN_PHOTOS, MC_MAX_PHOTOS } = await import("@/lib/model-calls");
  const photos = [...new Set(form.getAll("photoUrls").map(String))].filter((u) => blobUrlOk(u, userId) && new URL(u).pathname.startsWith(`/pros/${userId}/modelcalls/`)).slice(0, MC_MAX_PHOTOS);
  if (photos.length < MC_MIN_PHOTOS) return { error: `Add at least ${MC_MIN_PHOTOS} inspiration photo (up to ${MC_MAX_PHOTOS}) so models can see the look.` } as const;
  const videoRaw = str(form, "videoUrl", 500);
  let videoUrl: string | null = null, videoSec: number | null = null;
  if (videoRaw) {
    if (!blobUrlOk(videoRaw, userId) || !new URL(videoRaw).pathname.startsWith(`/pros/${userId}/look-video/`)) return { error: "That video didn't upload. Remove it and try again." } as const;
    const secs = await (await import("@/lib/video-length")).videoSeconds(videoRaw);
    if (secs === null || secs > LOOK_VIDEO_SECONDS + 0.5) return { error: `Videos can be up to ${LOOK_VIDEO_SECONDS} seconds. Remove it and add a shorter one.` } as const;
    videoUrl = videoRaw; videoSec = Math.round(secs);
  }
  const partner = await (await import("@/lib/partner-booking")).isPartner(userId);
  const want = str(form, "showOn", 10);
  const showOn = partner && ["student", "partner", "both"].includes(want) ? want : "student";
  const student = showOn !== "partner", pub = showOn !== "student";
  const fee = Math.max(0, Number((await getSettings())["fees.service_fee_cents"] ?? 500));
  const dollars = (k: string) => { const v = str(form, k, 12).replace(/[$,\s]/g, ""); return v === "" ? NaN : Number(v); };
  const price = dollars("price"), publicPrice = dollars("publicPrice");
  if (student && (!Number.isFinite(price) || price < 0)) return { error: "Enter the student price (0 for free)." } as const;
  if (pub && (!Number.isFinite(publicPrice) || publicPrice < 0)) return { error: "Enter the public price for your partner page (0 for free)." } as const;
  const studentPro = student ? Math.round(price * 100) : null;
  const publicPro = pub ? Math.round(publicPrice * 100) : null;
  if (studentPro !== null && studentPro + fee > MAX_PRICE_DOLLARS * 100) return { error: `Students can't be charged more than $${MAX_PRICE_DOLLARS} — with the $${(fee / 100).toFixed(0)} booking fee, the student price can be up to $${(MAX_PRICE_DOLLARS - fee / 100).toFixed(0)}.` } as const;
  const payMode = str(form, "payMode", 10) === "deposit" ? "deposit" : "full";
  let depositPro: number | null = null;
  if (payMode === "deposit") {
    const d = dollars("deposit");
    const lowest = Math.min(...[studentPro, publicPro].filter((x): x is number => x !== null));
    if (!Number.isFinite(d) || d < 1) return { error: "Enter a deposit of at least $1, or choose Pay in full." } as const;
    if (Math.round(d * 100) >= lowest) return { error: "The deposit has to be less than your price. For the full amount, choose Pay in full." } as const;
    depositPro = Math.round(d * 100);
  }
  const spots = Number(str(form, "spots", 3));
  if (!Number.isInteger(spots) || spots < 1 || spots > 20) return { error: "Spots should be between 1 and 20." } as const;
  if (opts.spotsTaken && spots < opts.spotsTaken) return { error: `${opts.spotsTaken} spot${opts.spotsTaken === 1 ? " is" : "s are"} already booked — spots can't go below that.` } as const;
  // Requirements (2026-12-23): ready-made boxes + the pro's own boxes, all sent as "requirements" (old "otherRequirement" still read).
  const extra = str(form, "otherRequirement", 120);
  const requirements = [...new Set([...form.getAll("requirements").map((v) => String(v).trim().slice(0, 120)), extra].filter(Boolean))].slice(0, 15);
  // price_cents is the student price (the column the student side and older code read); partner-only calls keep the public one there too.
  const mainPro = studentPro ?? publicPro!;
  return { values: {
    priceCents: mainPro + fee, proPriceCents: mainPro, serviceFeeCents: fee,
    publicProPriceCents: publicPro, publicPriceCents: publicPro === null ? null : publicPro + fee,
    showOn, payMode, depositProCents: depositPro,
    photos, photoUrl: photos[0], photoFit: cleanFits(String(form.get("photoFit") ?? ""), photos), videoUrl, videoSec,
    spots, requirements, about: str(form, "about", 2000) || null,
  } } as const;
}

export async function createModelCall(_: FormState, form: FormData): Promise<FormState> {
  const { user, profile } = await requirePro({ assistant: true });
  if (profile.reviewStatus !== "approved") return { error: "You can publish model calls once your profile is approved." };
  const serviceId = str(form, "serviceId", 40);
  const service = serviceId ? await db.query.proServices.findFirst({ where: and(eq(proServices.id, serviceId), eq(proServices.userId, user.id)) }) : null;
  if (!service) return { error: "Choose one of your services." };
  const flexible = form.get("flexible") === "on";
  let startsAt: Date;
  if (flexible) {
    // Open time: models pick from your availability until this date (end of day); default 30 days.
    const until = str(form, "openUntil", 10);
    const end = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    startsAt = chicagoToUtc(end, "23:59");
    if (startsAt.getTime() < Date.now()) return { error: "Choose an open-until date in the future." };
  } else {
    const day = str(form, "day", 10);
    const time = str(form, "time", 5);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return { error: "Choose a date and time, or turn on Open time." };
    startsAt = chicagoToUtc(day, time);
    if (startsAt.getTime() < Date.now() + 60 * 60 * 1000) return { error: "Pick a time at least an hour from now." };
  }
  const f = await modelCallFields(user.id, form);
  if ("error" in f) return { error: f.error };
  const duration = Number(str(form, "duration", 4)) || service.durationMin;
  await db.insert(modelCalls).values({ userId: user.id, categoryId: service.categoryId, serviceName: service.name, startsAt, durationMin: duration, flexible, ...f.values });
  await noteIfAssistant("model_call_posted");
  revalidatePath("/pro", "layout");
  redirect("/pro/model-calls");
}

/** Edit an open Model Call — add the required inspiration photos, change where it shows, prices, payment, spots, details. */
export async function updateModelCall(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro({ assistant: true });
  const id = str(form, "id", 40);
  const call = /^[0-9a-f-]{36}$/.test(id) ? await db.query.modelCalls.findFirst({ where: and(eq(modelCalls.id, id), eq(modelCalls.userId, user.id)) }) : null;
  if (!call || !["open", "full"].includes(call.status)) return { error: "This model call can't be edited anymore." };
  const f = await modelCallFields(user.id, form, { spotsTaken: call.spotsTaken });
  if ("error" in f) return { error: f.error };
  const status = call.status === "full" && f.values.spots > call.spotsTaken ? "open" : call.status;
  await db.update(modelCalls).set({ ...f.values, status }).where(and(eq(modelCalls.id, call.id), eq(modelCalls.userId, user.id)));
  await noteIfAssistant("model_call_edited");
  revalidatePath("/pro", "layout");
  redirect("/pro/model-calls?saved=1");
}

export async function cancelModelCall(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("model_call_cancelled");
  await db
    .update(modelCalls)
    .set({ status: "cancelled" })
    .where(and(eq(modelCalls.id, String(form.get("id"))), eq(modelCalls.userId, user.id), inArray(modelCalls.status, ["open", "full"])));
  revalidatePath("/pro", "layout");
}

// ---------- Calendar ----------
export async function addBlock(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const day = str(form, "day", 10);
  const start = str(form, "start", 5);
  const end = str(form, "end", 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return { error: "Choose a date, start and end time." };
  if (toMinutes(end) <= toMinutes(start)) return { error: "End time must be after the start time." };
  await db.insert(proBlocks).values({ userId: user.id, startsAt: chicagoToUtc(day, start), endsAt: chicagoToUtc(day, end), reason: str(form, "reason", 80) || null });
  revalidatePath("/pro/calendar");
  return { ok: "Time blocked." };
}

export async function removeBlock(form: FormData) {
  const { user } = await requirePro();
  await db.delete(proBlocks).where(and(eq(proBlocks.id, String(form.get("id"))), eq(proBlocks.userId, user.id)));
  revalidatePath("/pro/calendar");
}

export async function toggleVacation() {
  const { user, profile } = await requirePro();
  await db.update(professionalProfiles).set({ vacationMode: !profile.vacationMode }).where(eq(professionalProfiles.userId, user.id));
  if (!profile.vacationMode) {
    // Going on vacation clears any openings still posted for today or later.
    await db.delete(proOpenings).where(and(eq(proOpenings.userId, user.id), gt(proOpenings.day, "1900-01-01")));
  }
  revalidatePath("/pro", "layout");
}

/** Remove a cancelled or finished Model Call from your list. Past appointments made through it are kept. */
export async function deleteModelCall(form: FormData) {
  const { user } = await requirePro({ assistant: true });
  await noteIfAssistant("model_call_deleted");
  const id = String(form.get("id"));
  const call = await db.query.modelCalls.findFirst({ where: and(eq(modelCalls.id, id), eq(modelCalls.userId, user.id)) });
  if (!call) return;
  const done = call.status === "cancelled" || call.startsAt.getTime() < Date.now();
  if (!done) return; // open calls are cancelled first
  const upcoming = await db.query.bookings.findFirst({ where: and(eq(bookings.modelCallId, id), inArray(bookings.status, ["confirmed", "pending_payment"]), gt(bookings.startsAt, new Date())) });
  if (upcoming) return;
  await db.update(bookings).set({ modelCallId: null }).where(eq(bookings.modelCallId, id));
  await db.delete(modelCalls).where(eq(modelCalls.id, id));
  revalidatePath("/pro", "layout");
}

// ---------- Go live ----------
/** The professional's own switch: Go live (show in search) or Go offline. Payouts are never required. */
export async function setGoLive(form: FormData) {
  const { user, profile } = await requirePro({ self: true });
  const on = form.get("on") === "1";
  if (on && (await proReadiness(profile)).length > 0) return; // the card lists what's left instead
  await db.update(professionalProfiles).set({ searchable: on }).where(eq(professionalProfiles.userId, user.id));
  if (on) {
    // Their public booking page just appeared — tell Bing & co. now (never blocks going live).
    const { ensureProSlug } = await import("@/lib/connections");
    const slug = await ensureProSlug(user.id).catch(() => null);
    await (await import("@/lib/indexnow")).pingProPage(slug).catch(() => {});
  }
  revalidatePath("/pro", "layout");
  revalidatePath("/home");
}


/** Services & prices: check a just-uploaded 360° service video (length ≤ the look-video limit) before it's added to the row. */
export async function checkServiceVideo(url: string): Promise<{ error?: string; sec?: number }> {
  const { user } = await requirePro({ assistant: true });
  const discard = async () => { try { const { del } = await import("@vercel/blob"); await del(url); } catch (e) { console.error(e); } };
  if (!url || !blobUrlOk(url, user.id) || !new URL(url).pathname.startsWith(`/pros/${user.id}/look-video/`)) return { error: "Upload didn't complete. Try again." };
  const secs = await (await import("@/lib/video-length")).videoSeconds(url);
  if (secs === null) { await discard(); return { error: "We couldn't read this video. Try an MP4 or a video straight from your phone's camera." }; }
  if (secs > LOOK_VIDEO_SECONDS + 0.5) { await discard(); return { error: `This video is ${Math.round(secs)} seconds. It can be up to ${LOOK_VIDEO_SECONDS} seconds — trim it and try again.` }; }
  return { sec: Math.round(secs * 10) / 10 };
}
