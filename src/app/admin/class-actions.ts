"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, liveClasses, classModels, classSeats, cities } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { chicagoToUtc } from "@/lib/time";
import { announceClass, cancelClass, classCounts, getClass } from "@/lib/live-classes";

/** Model Call Classes — the main owner's (2026-11-28). Every change is logged. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 400) => String(f.get(k) ?? "").trim().slice(0, max);
const cents = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const int = (v: string) => { const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const refresh = () => { revalidatePath("/admin/classes", "layout"); revalidatePath("/pro/learn", "layout"); revalidatePath("/pro/home"); revalidatePath("/model-calls"); };

async function cityByName(name: string) {
  const n = name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  if (!n) return null;
  const [m] = await db.select({ id: cities.id }).from(cities).where(and(eq(cities.state, "TX"), sql`lower(${cities.name}) = lower(${n})`)).orderBy(cities.id).limit(1);
  return m?.id ?? null;
}

/** Reads and checks the whole form. Prices/seats are locked once a seat is paid (except adding seats). */
async function readForm(form: FormData, locked?: { seats: number }) {
  const v = {
    title: s(form, "title", 120), modelTitle: s(form, "modelTitle", 80), educatorName: s(form, "educatorName", 100), educatorTitle: s(form, "educatorTitle", 100) || null,
    description: s(form, "description", 3000) || null, modelAbout: s(form, "modelAbout", 2000) || null, prepNote: s(form, "prepNote", 600) || null,
    ownHairNote: s(form, "ownHairNote", 300) || null, bringNote: s(form, "bringNote", 600) || null, place: s(form, "place", 200) || null,
    notify: form.get("notify") === "on",
  };
  if (!v.title) return { error: "Enter the class name hairdressers will see." };
  if (!v.modelTitle) return { error: "Enter the name models will see (for example Sleek Ponytail)." };
  if (!v.educatorName) return { error: "Enter the educator's name." };
  const categoryIds = [...new Set(form.getAll("cat").map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))];
  if (!categoryIds.length) return { error: "Choose at least one category — only those professionals see the class." };
  let cityIds: number[] | null = null;
  if (s(form, "cityScope", 10) === "chosen") {
    const names = s(form, "cities", 1000).split(",").map((x) => x.trim()).filter(Boolean);
    const ids: number[] = [];
    for (const n of names) { const id = await cityByName(n); if (!id) return { error: `We couldn't find the city "${n}".` }; ids.push(id); }
    if (!ids.length) return { error: "Type the cities, separated by commas, or choose All cities." };
    cityIds = [...new Set(ids)];
  }
  const cityId = await cityByName(s(form, "city", 80));
  if (!cityId) return { error: "Enter the city where the class happens (for example Frisco)." };
  const date = s(form, "date", 10), start = s(form, "start", 5), end = s(form, "end", 5), close = s(form, "closes", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return { error: "Enter the date, start time and end time." };
  const startsAt = chicagoToUtc(date, start), endsAt = chicagoToUtc(date, end);
  if (endsAt <= startsAt) return { error: "The end time must be after the start time." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(close)) return { error: "Enter the date sign-up closes." };
  const signupClosesAt = chicagoToUtc(close, "23:59");
  if (signupClosesAt > startsAt) return { error: "Sign-up has to close before the class starts." };
  const serviceMinutes = int(s(form, "minutes", 4));
  if (!(serviceMinutes >= 15 && serviceMinutes <= 600)) return { error: "Enter how long each model's service takes (15–600 minutes)." };
  const seats = int(s(form, "seats", 4)), minSeats = int(s(form, "minSeats", 4));
  if (!(seats >= 1 && seats <= 200)) return { error: "Enter how many hairdresser seats (1–200)." };
  if (locked && seats < locked.seats) return { error: `Seats can't go below ${locked.seats} — that many are already paid.` };
  if (!(minSeats >= 1 && minSeats <= seats)) return { error: "The minimum to run must be between 1 and the number of seats." };
  const seatPriceCents = cents(s(form, "seatPrice", 10)), priceOwnCents = cents(s(form, "priceOwn", 10)), priceHairCents = cents(s(form, "priceHair", 10));
  if (!(seatPriceCents >= 0 && seatPriceCents <= 500000)) return { error: "Enter the seat price." };
  if (!(priceOwnCents >= 500 && priceHairCents >= 500)) return { error: "Enter both model prices ($5 or more)." };
  return { ok: { ...v, categoryIds, cityIds, cityId, startsAt, endsAt, signupClosesAt, serviceMinutes, seats, minSeats, seatPriceCents, priceOwnCents, priceHairCents } };
}

export async function createClass(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const r = await readForm(form);
  if ("error" in r && r.error) return { error: r.error };
  const [c] = await db.insert(liveClasses).values({ ...r.ok!, createdBy: user.id }).returning();
  await logActivity({ actorUserId: user.id, action: "classes.created", targetType: "live_class", targetId: c.id, after: r.ok });
  refresh();
  redirect(`/admin/classes/${c.id}?saved=1`);
}

export async function updateClass(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const c = await getClass(s(form, "id", 40));
  if (!c || c.status === "cancelled" || c.status === "done") return { error: "This class can't be changed." };
  const k = await classCounts(c.id);
  const r = await readForm(form, { seats: k.seatsPaid });
  if ("error" in r && r.error) return { error: r.error };
  const v = r.ok!;
  // Once people have paid, their price and the minimum stay as they were.
  const paid = k.seatsPaid > 0 || k.modelsPaid > 0;
  const next = paid ? { ...v, seatPriceCents: c.seatPriceCents, priceOwnCents: c.priceOwnCents, priceHairCents: c.priceHairCents, minSeats: c.minSeats } : v;
  await db.update(liveClasses).set({ ...next, updatedAt: new Date() }).where(eq(liveClasses.id, c.id));
  await logActivity({ actorUserId: user.id, action: "classes.updated", targetType: "live_class", targetId: c.id, before: c, after: next });
  refresh();
  return { ok: paid ? "Saved. Prices and the minimum stay the same because people have already paid." : "Saved." };
}

export async function addClassPhotos(classId: string, urls: string[]): Promise<{ error?: string }> {
  const { user } = await requireMainOwner();
  const c = await getClass(classId);
  if (!c) return { error: "Class not found." };
  const ok = urls.filter((u) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith(".public.blob.vercel-storage.com") && x.pathname.startsWith(`/students/${user.id}/class/`); } catch { return false; } });
  const photos = [...c.photos, ...ok].slice(0, 3);
  await db.update(liveClasses).set({ photos, updatedAt: new Date() }).where(eq(liveClasses.id, c.id));
  await logActivity({ actorUserId: user.id, action: "classes.photos", targetType: "live_class", targetId: c.id, after: { photos } });
  refresh();
  return c.photos.length + ok.length > 3 ? { error: "Up to 3 photos — the first 3 were kept." } : {};
}

export async function removeClassPhoto(form: FormData) {
  const { user } = await requireMainOwner();
  const c = await getClass(s(form, "id", 40));
  if (!c) return;
  const photos = c.photos.filter((p) => p !== s(form, "url", 600));
  await db.update(liveClasses).set({ photos, updatedAt: new Date() }).where(eq(liveClasses.id, c.id));
  await logActivity({ actorUserId: user.id, action: "classes.photos", targetType: "live_class", targetId: c.id, after: { photos } });
  refresh();
}

export async function publishClass(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const c = await getClass(s(form, "id", 40));
  if (!c || c.status !== "draft") return { error: "Only a draft can be published." };
  if (!c.photos.length) return { error: "Add at least one photo first — models see it on Model Calls." };
  if (c.signupClosesAt.getTime() < Date.now()) return { error: "The sign-up date has passed. Change it first." };
  await db.update(liveClasses).set({ status: "published", publishedAt: new Date(), updatedAt: new Date() }).where(and(eq(liveClasses.id, c.id), eq(liveClasses.status, "draft")));
  const told = await announceClass({ ...c, status: "published" });
  await logActivity({ actorUserId: user.id, action: "classes.published", targetType: "live_class", targetId: c.id, after: { told } });
  refresh();
  return { ok: `Published. ${told} professional${told === 1 ? "" : "s"} can see it on Home and in Learn at Nearest.` };
}

export async function cancelClassAction(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const c = await getClass(s(form, "id", 40));
  if (!c) return { error: "Class not found." };
  const reason = s(form, "reason", 300) || "Nearest had to cancel it.";
  const r = await cancelClass(c.id, reason);
  await logActivity({ actorUserId: user.id, action: "classes.cancelled", targetType: "live_class", targetId: c.id, after: { reason, ...r } });
  refresh();
  return { ok: `Cancelled. ${r.seats} hairdresser${r.seats === 1 ? "" : "s"} and ${r.models} model${r.models === 1 ? "" : "s"} got Nearest credit.` };
}

/** Change who works on whom (the automatic pairing is first paid, first paired). */
export async function setPairing(form: FormData) {
  const { user } = await requireMainOwner();
  const modelId = s(form, "modelId", 40), seatId = s(form, "seatId", 40);
  const m = await db.query.classModels.findFirst({ where: eq(classModels.id, modelId) });
  if (!m) return;
  const seat = seatId ? await db.query.classSeats.findFirst({ where: and(eq(classSeats.id, seatId), eq(classSeats.classId, m.classId), eq(classSeats.status, "paid")) }) : null;
  if (seatId && !seat) return;
  if (seat) await db.update(classModels).set({ seatId: null }).where(and(eq(classModels.classId, m.classId), eq(classModels.seatId, seat.id)));
  await db.update(classModels).set({ seatId: seat?.id ?? null }).where(eq(classModels.id, m.id));
  await logActivity({ actorUserId: user.id, action: "classes.pairing", targetType: "class_model", targetId: m.id, before: { seatId: m.seatId }, after: { seatId: seat?.id ?? null } });
  refresh();
}
