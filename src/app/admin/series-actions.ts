"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, classSeries, classDates, classHolds, cities, users } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { chicagoToUtc } from "@/lib/time";
import { sendEmail } from "@/lib/email";
import { abs } from "@/lib/public/site";
import { ensureSeries, cancelDate, refundBag, dateCounts, SERIES_SLUG } from "@/lib/class-series";

/** Free class series (The Fluffy Ponytail) — the main owner's (2026-12-25). Every change is logged. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 400) => String(f.get(k) ?? "").trim().slice(0, max);
const int = (v: string) => { const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const cents = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const refresh = () => { revalidatePath("/admin/free-classes"); revalidatePath(`/${SERIES_SLUG}`); revalidatePath("/model-calls"); revalidatePath("/browse"); revalidatePath("/pro/model-calls"); };

async function cityByName(name: string) {
  const n = name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  if (!n) return null;
  const [m] = await db.select({ id: cities.id }).from(cities).where(and(eq(cities.state, "TX"), sql`lower(${cities.name}) = lower(${n})`)).orderBy(cities.id).limit(1);
  return m?.id ?? null;
}

export async function saveSeriesPage(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const before = await ensureSeries();
  const title = s(form, "title", 120);
  if (!title) return { error: "Give the class a title." };
  const next = { title, description: s(form, "description", 2000) || null, showInModelCalls: form.get("showInModelCalls") === "on", status: form.get("published") === "on" ? "published" : "draft" };
  if (next.status === "published" && !before.photos.length) return { error: "Add at least one photo of the finished look before opening registration." };
  await db.update(classSeries).set({ ...next, updatedAt: new Date() }).where(eq(classSeries.id, before.id));
  await logActivity({ actorUserId: user.id, action: "free_class.page", targetType: "class_series", targetId: before.slug, before: { title: before.title, description: before.description, showInModelCalls: before.showInModelCalls, status: before.status }, after: next });
  refresh();
  return { ok: next.status === "published" ? "Saved — registration is open." : "Saved — registration is closed (draft)." };
}

const ownUrl = (u: string, userId: string, folder: string) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith(".public.blob.vercel-storage.com") && x.pathname.startsWith(`/students/${userId}/${folder}/`); } catch { return false; } };

export async function addSeriesPhotos(urls: string[]): Promise<{ error?: string }> {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  const ok = urls.filter((u) => ownUrl(u, user.id, "class-series"));
  const photos = [...c.photos, ...ok].slice(0, 8);
  await db.update(classSeries).set({ photos, updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.photos", targetType: "class_series", targetId: c.slug, before: c.photos, after: photos });
  refresh();
  return c.photos.length + ok.length > 8 ? { error: "Up to 8 photos — the first 8 were kept." } : {};
}

export async function removeSeriesPhoto(form: FormData) {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  const photos = c.photos.filter((p) => p !== s(form, "url", 600));
  await db.update(classSeries).set({ photos, updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.photos", targetType: "class_series", targetId: c.slug, before: c.photos, after: photos });
  refresh();
}

export async function setSeriesVideo(url: string): Promise<{ error?: string }> {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  if (!ownUrl(url, user.id, "class-video")) return { error: "That upload didn't work. Try again." };
  await db.update(classSeries).set({ videoUrl: url, updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.video", targetType: "class_series", targetId: c.slug, before: c.videoUrl, after: url });
  refresh();
  return {};
}

export async function removeSeriesVideo() {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  await db.update(classSeries).set({ videoUrl: null, updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.video", targetType: "class_series", targetId: c.slug, before: c.videoUrl, after: null });
  refresh();
}

/** Add a Sunday: date, time, private address, city and seats for each side. */
export async function addClassDate(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  const day = s(form, "day", 10), start = s(form, "start", 5), end = s(form, "end", 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return { error: "Enter the date, start time and end time." };
  const startsAt = chicagoToUtc(day, start), endsAt = chicagoToUtc(day, end);
  if (endsAt <= startsAt) return { error: "The end time must be after the start time." };
  if (startsAt.getTime() <= Date.now()) return { error: "Pick a date in the future." };
  const proSeats = int(s(form, "proSeats")), studentSeats = int(s(form, "studentSeats"));
  if (!(proSeats >= 1 && proSeats <= 500) || !(studentSeats >= 1 && studentSeats <= 500)) return { error: "Seats must be between 1 and 500 for each side." };
  const cityName = s(form, "city", 80);
  const cityId = cityName ? await cityByName(cityName) : null;
  if (cityName && !cityId) return { error: `We don't have a Texas city called ${cityName}. Check the spelling.` };
  const [row] = await db.insert(classDates).values({ seriesId: c.id, startsAt, endsAt, cityId, place: s(form, "place", 200) || null, proSeats, studentSeats }).returning();
  await logActivity({ actorUserId: user.id, action: "free_class.date_added", targetType: "class_date", targetId: row.id, after: { day, start, end, cityName, place: row.place, proSeats, studentSeats } });
  refresh();
  return { ok: "Sunday added." };
}

/** Change a Sunday's seats or address. Seats can't go below the seats already taken. */
export async function updateClassDate(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const id = s(form, "dateId", 40);
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, id) });
  if (!d || d.status !== "open") return { error: "That Sunday can't be changed." };
  const k = (await dateCounts([d.id]))[d.id];
  const proSeats = int(s(form, "proSeats")), studentSeats = int(s(form, "studentSeats"));
  if (!(proSeats >= k.pro && proSeats <= 500) || !(studentSeats >= k.student && studentSeats <= 500)) return { error: `Seats can't go below what's taken (${k.pro} pros, ${k.student} students).` };
  const next = { proSeats, studentSeats, place: s(form, "place", 200) || null };
  await db.update(classDates).set(next).where(eq(classDates.id, d.id));
  await logActivity({ actorUserId: user.id, action: "free_class.date_updated", targetType: "class_date", targetId: d.id, before: { proSeats: d.proSeats, studentSeats: d.studentSeats, place: d.place }, after: next });
  refresh();
  return { ok: "Saved." };
}

export async function cancelClassDate(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm — everyone on this Sunday is emailed." };
  const id = s(form, "dateId", 40);
  const reason = s(form, "reason", 300);
  const n = await cancelDate(id, reason);
  await logActivity({ actorUserId: user.id, action: "free_class.date_cancelled", targetType: "class_date", targetId: id, after: { reason, told: n } });
  refresh();
  return { ok: `Cancelled. ${n} ${n === 1 ? "person was" : "people were"} emailed.` };
}

/** The class bag: items, price and how many bags there are. Nothing is preset. */
export async function saveBag(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const c = await ensureSeries();
  const items: { name: string; qty: number }[] = [];
  for (let i = 0; i < 15; i++) {
    const name = s(form, `item_${i}`, 80);
    if (!name) continue;
    const qty = int(s(form, `qty_${i}`) || "1");
    items.push({ name, qty: qty >= 1 && qty <= 99 ? qty : 1 });
  }
  const priceRaw = s(form, "price", 20), countRaw = s(form, "count", 10);
  const price = priceRaw ? cents(priceRaw) : null;
  if (priceRaw && (!Number.isFinite(price) || (price ?? 0) < 100 || (price ?? 0) > 100000)) return { error: "Enter a bag price between $1 and $1,000." };
  const count = countRaw ? int(countRaw) : null;
  if (countRaw && !((count ?? -1) >= 0 && (count ?? 0) <= 10000)) return { error: "Enter how many bags you have (a whole number)." };
  const on = form.get("bagOn") === "on";
  if (on && (!items.length || !price)) return { error: "Add at least one item and a price before showing the bag on registration." };
  const next = { bagItems: items, bagPriceCents: price, bagCount: count, bagOn: on };
  await db.update(classSeries).set({ ...next, updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.bag", targetType: "class_series", targetId: c.slug, before: { bagItems: c.bagItems, bagPriceCents: c.bagPriceCents, bagCount: c.bagCount, bagOn: c.bagOn }, after: next });
  refresh();
  return { ok: "Bag saved." };
}

/** Owner releases someone's seat (held, ready or signed). */
export async function releaseHold(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const [row] = await db.update(classHolds).set({ status: "released", releasedAt: new Date(), releaseReason: "Released by Nearest" })
    .where(and(eq(classHolds.id, id), inArray(classHolds.status, ["held", "ready", "signed"]))).returning();
  if (row) await logActivity({ actorUserId: user.id, action: "free_class.released", targetType: "class_hold", targetId: id, before: "active", after: "released" });
  refresh();
  redirect(`/admin/free-classes?date=${row?.dateId ?? ""}#roster`);
}

export async function refundBagAction(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const r = await refundBag(id);
  if ("ok" in r) await logActivity({ actorUserId: user.id, action: "free_class.bag_refunded", targetType: "class_hold", targetId: id, before: "paid", after: "refunded" });
  refresh();
}

/** Email everyone signed up for one Sunday. */
export async function emailSunday(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const id = s(form, "dateId", 40);
  const subject = s(form, "subject", 120), body = s(form, "body", 3000);
  if (!subject || !body) return { error: "Write a subject and a message." };
  const c = await ensureSeries();
  const rows = await db.select({ email: users.email }).from(classHolds).innerJoin(users, eq(users.id, classHolds.userId)).where(and(eq(classHolds.dateId, id), eq(classHolds.status, "signed")));
  let sent = 0;
  for (const r of rows) {
    try { const x = await sendEmail({ to: r.email, subject, eyebrow: `Nearest · ${c.title}`, heading: subject, lines: body.split(/\n+/).filter(Boolean), button: { label: "See my class", url: abs(`/${c.slug}`) } }); if (x.sent) sent++; } catch (e) { console.error("class email", e); }
  }
  await logActivity({ actorUserId: user.id, action: "free_class.emailed", targetType: "class_date", targetId: id, after: { subject, people: rows.length } });
  return { ok: `Sent to ${sent} of ${rows.length} signed-up ${rows.length === 1 ? "person" : "people"}.` };
}
