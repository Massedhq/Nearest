"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, classSeries, classDates, classHolds, cities, categories, users } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { chicagoToUtc } from "@/lib/time";
import { EARLY_DAYS, notifyWorkshop } from "@/lib/classroom";
import { sendEmail } from "@/lib/email";
import { abs } from "@/lib/public/site";
import { seriesById, slugFor, studentSlugFor, publishProblems, cancelDate, refundBag, dateCounts, checkIn, sendGuardianWaiver, classPath, scheduleLines, longDay, DEFAULT_INCLUDED, STUDENT_INCLUDED, DEFAULT_AFTER } from "@/lib/class-series";

/** Free classes — the main owner's (2026-12-25). Any number of classes, each with its own link. Every change is logged. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 400) => String(f.get(k) ?? "").trim().slice(0, max);
const int = (v: unknown) => { const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const cents = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const refresh = (slug?: string) => { revalidatePath("/admin/free-classes", "layout"); if (slug) revalidatePath(`/class/${slug}`); revalidatePath("/model-calls"); revalidatePath("/browse"); revalidatePath("/pro/model-calls"); };
const json = <T,>(v: string, fallback: T): T => { try { return JSON.parse(v) as T; } catch { return fallback; } };
const ownUrl = (u: string, userId: string, folder: string) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith(".public.blob.vercel-storage.com") && x.pathname.startsWith(`/students/${userId}/${folder}/`); } catch { return false; } };

/** City in the chosen state (2026-12-26, owner: pick a state, not just a city). "Plano, TX" typed in the box wins over the dropdown. */
async function cityByName(name: string, state = "TX") {
  const typed = name.match(/,\s*([A-Za-z]{2})$/);
  const st = (typed ? typed[1] : state || "TX").toUpperCase();
  const n = name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  if (!n) return null;
  const [m] = await db.select({ id: cities.id }).from(cities).where(and(eq(cities.state, st), sql`lower(${cities.name}) = lower(${n})`)).orderBy(cities.id).limit(1);
  return m?.id ?? null;
}
const cleanState = (v: unknown) => (typeof v === "string" && /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : "TX");
const missingCity = (name: string, st: string) => `We don't have ${name.replace(/,\s*[A-Za-z]{2}$/, "").trim()}, ${st} on Nearest yet. Check the spelling and the state, or add the city first in Admin → Coverage (State + ZIP).`;

type DateRow = { id?: string; day: string; checkin: string; start: string; end: string; city: string; state?: string; place: string; pro: string | number; stu: string | number };

/**
 * Create or update a free class from the one setup form: details, who sees it, photos + video, what's included,
 * schedule, waiver, class bag and its dates. A new class gets its own link (/class/<slug>) the moment it's saved.
 * It stays a draft until the owner taps Publish live.
 */
export async function saveClass(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const id = s(form, "id", 40);
  const before = id ? await seriesById(id) : null;
  if (id && !before) return { error: "That class wasn't found." };
  const title = s(form, "title", 120);
  if (!title) return { error: "Give the class a name." };
  const studentTitle = s(form, "studentTitle", 120);
  if (!studentTitle) return { error: "Give the model call a name for students." };
  if (studentTitle.toLowerCase() === title.toLowerCase()) return { error: "Students and professionals can't see the same name — give the model call its own name." };

  const photos = json<string[]>(s(form, "photos", 20000), []).filter((u) => typeof u === "string" && (ownUrl(u, user.id, "class-series") || before?.photos.includes(u))).slice(0, 8);
  const video = s(form, "video", 600);
  const videoUrl = video && (ownUrl(video, user.id, "class-video") || video === before?.videoUrl) ? video : null;

  const activeCats = (await db.select({ id: categories.id }).from(categories).where(eq(categories.active, true))).map((c) => c.id);
  const categoryIds = json<number[]>(s(form, "categoryIds", 2000), []).map(Number).filter((c) => activeCats.includes(c));
  let categoryId = int(s(form, "categoryId"));
  if (!categoryIds.includes(categoryId)) categoryId = categoryIds[0] ?? NaN;

  let cityIds: number[] | null = null;
  if (form.get("cityMode") === "some") {
    cityIds = [];
    const citiesState = cleanState(form.get("citiesState"));
    for (const name of s(form, "cities", 2000).split(/[;\n]|,(?!\s*[A-Za-z]{2}\s*(?:[,;\n]|$))/).map((x) => x.trim()).filter(Boolean)) {
      const c = await cityByName(name, citiesState);
      if (!c) return { error: missingCity(name, citiesState) };
      cityIds.push(c);
    }
    if (!cityIds.length) return { error: "Type at least one city, or choose All cities." };
  }

  const studentIncluded = s(form, "studentIncluded", 3000).split("\n").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 12);
  const included = s(form, "included", 3000).split("\n").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 12);
  const bagItems = json<{ name: string; qty: number }[]>(s(form, "bagItems", 5000), []).map((b) => ({ name: String(b.name ?? "").trim().slice(0, 80), qty: Math.min(99, Math.max(1, int(b.qty) || 1)) })).filter((b) => b.name).slice(0, 15);
  const priceRaw = s(form, "bagPrice", 20), countRaw = s(form, "bagCount", 10);
  const bagPriceCents = priceRaw ? cents(priceRaw) : null;
  if (priceRaw && (!Number.isFinite(bagPriceCents) || (bagPriceCents ?? 0) < 100 || (bagPriceCents ?? 0) > 100000)) return { error: "Enter a bag price between $1 and $1,000." };
  const bagCount = countRaw ? int(countRaw) : null;
  if (countRaw && !((bagCount ?? -1) >= 0)) return { error: "Enter how many bags you have (a whole number)." };
  const bagOn = form.get("bagOn") === "on";
  if (bagOn && (!bagItems.length || !bagPriceCents)) return { error: "Add at least one bag item and a price before showing the bag." };

  // Nearest Classroom early access (2026-12-28): members first, then everyone (public defaults to 7 days later).
  const dt = (k: string) => { const v = s(form, k, 20); const m = v.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/); return m ? chicagoToUtc(m[1], m[2]) : null; };
  const earlyAccessAt = dt("earlyAccessAt");
  const publicAt = dt("publicAt") ?? (earlyAccessAt ? new Date(earlyAccessAt.getTime() + EARLY_DAYS * 86_400_000) : null);
  if (earlyAccessAt && publicAt && publicAt <= earlyAccessAt) return { error: "Public registration has to open after early access." };

  const values = {
    earlyAccessAt, publicAt,
    title, studentTitle, eligibility: (["students", "nonstudents", "everyone"].includes(String(form.get("eligibility"))) ? String(form.get("eligibility")) : "students"), studentBring: s(form, "studentBring", 2000) || null, studentIncluded: studentIncluded.length ? studentIncluded : STUDENT_INCLUDED, description: s(form, "description", 3000) || null, educatorName: s(form, "educatorName", 100) || null, educatorTitle: s(form, "educatorTitle", 100) || null,
    learn: s(form, "learn", 3000) || null, modelGets: s(form, "modelGets", 3000) || null, beforeNote: s(form, "beforeNote", 2000) || null, proExpect: s(form, "proExpect", 2000) || null,
    categoryIds, categoryId: Number.isFinite(categoryId) ? categoryId : null, cityIds,
    photos, videoUrl, sponsored: form.get("sponsored") === "on", included: included.length ? included : DEFAULT_INCLUDED,
    afterClass: s(form, "afterClass", 600) || DEFAULT_AFTER, waiverOn: form.get("waiverOn") === "on", showInModelCalls: form.get("showInModelCalls") === "on",
    bagItems, bagPriceCents, bagCount, bagOn, updatedAt: new Date(),
  };

  // Dates: check every row before saving anything.
  const rows = json<DateRow[]>(s(form, "dates", 20000), []);
  const plan: { id?: string; v: { checkinAt: Date | null; startsAt: Date; endsAt: Date; cityId: number | null; place: string | null; proSeats: number; studentSeats: number } }[] = [];
  for (const r of rows) {
    if (!r.day && !r.start && !r.id) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.day) || !/^\d{2}:\d{2}$/.test(r.start) || !/^\d{2}:\d{2}$/.test(r.end)) return { error: "Each date needs a day, a class start time and an end time." };
    const startsAt = chicagoToUtc(r.day, r.start), endsAt = chicagoToUtc(r.day, r.end);
    const checkinAt = /^\d{2}:\d{2}$/.test(r.checkin) ? chicagoToUtc(r.day, r.checkin) : null;
    if (endsAt <= startsAt) return { error: `The end time must be after the start time (${r.day}).` };
    if (checkinAt && checkinAt > startsAt) return { error: `Check-in must be before the class starts (${r.day}).` };
    const proSeats = int(r.pro), studentSeats = int(r.stu);
    if (!(proSeats >= 1 && proSeats <= 500) || !(studentSeats >= 1 && studentSeats <= 500)) return { error: `Seats must be between 1 and 500 for each side (${r.day}).` };
    const st = cleanState(r.state);
    const cityId = r.city?.trim() ? await cityByName(r.city, st) : null;
    if (r.city?.trim() && !cityId) return { error: `${missingCity(r.city, st)} (${r.day})` };
    if (!r.id && startsAt.getTime() <= Date.now()) return { error: `Pick a future date (${r.day}).` };
    plan.push({ id: r.id, v: { checkinAt, startsAt, endsAt, cityId, place: r.place?.trim().slice(0, 200) || null, proSeats, studentSeats } });
  }
  if (before) {
    const ids = plan.map((p) => p.id).filter((x): x is string => Boolean(x));
    const existing = ids.length ? await db.select().from(classDates).where(and(eq(classDates.seriesId, before.id), inArray(classDates.id, ids))) : [];
    const k = await dateCounts(ids);
    for (const p of plan.filter((x) => x.id)) {
      const d = existing.find((e) => e.id === p.id);
      if (!d) return { error: "One of the dates doesn't belong to this class." };
      if (p.v.proSeats < k[d.id].pro || p.v.studentSeats < k[d.id].student) return { error: `Seats can't go below what's taken on ${p.v.startsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })} (${k[d.id].pro} pros, ${k[d.id].student} students).` };
    }
  }

  let series = before;
  if (!series) {
    const slug = await slugFor(title);
    [series] = await db.insert(classSeries).values({ slug, studentSlug: await studentSlugFor(studentTitle), ...values }).returning();
  } else {
    if (before!.status === "published" && !photos.length) return { error: "A live class needs at least one photo." };
    [series] = await db.update(classSeries).set({ ...values, ...(before!.studentSlug ? {} : { studentSlug: await studentSlugFor(studentTitle, before!.id) }) }).where(eq(classSeries.id, before!.id)).returning();
  }
  // Saved dates the owner removed (2026-12-26): nobody ever signed up → deleted; otherwise cancelled (everyone signed up is emailed).
  let removed = 0, cancelled = 0;
  if (before) {
    const keep = new Set(plan.map((p) => p.id).filter(Boolean) as string[]);
    const open = await db.select({ id: classDates.id }).from(classDates).where(and(eq(classDates.seriesId, before.id), eq(classDates.status, "open")));
    for (const o of open.filter((x) => !keep.has(x.id))) {
      const any = await db.query.classHolds.findFirst({ where: eq(classHolds.dateId, o.id) });
      if (!any) { await db.delete(classDates).where(and(eq(classDates.id, o.id), eq(classDates.status, "open"))); removed++; }
      else { await cancelDate(o.id, ""); cancelled++; }
    }
  }
  const addedPlaces: { dateId: string; place: string }[] = [];
  for (const p of plan) {
    if (p.id) {
      const old = await db.query.classDates.findFirst({ where: eq(classDates.id, p.id) });
      if (!old || old.status !== "open") continue;
      await db.update(classDates).set(p.v).where(eq(classDates.id, p.id));
      if (!old.place && p.v.place) addedPlaces.push({ dateId: p.id, place: p.v.place });
    } else {
      await db.insert(classDates).values({ seriesId: series!.id, ...p.v });
    }
  }
  // An address added later goes to everyone already signed up for that date.
  for (const a of addedPlaces) await tellAddress(a.dateId, series!.title, series!.slug);
  await logActivity({ actorUserId: user.id, action: before ? "free_class.updated" : "free_class.created", targetType: "class_series", targetId: series!.slug, before: before ?? undefined, after: { ...values, dates: plan.length, datesRemoved: removed, datesCancelled: cancelled } });
  refresh(series!.slug);
  if (!before) redirect(`/admin/free-classes/${series!.id}?saved=new`);
  return { ok: `Saved.${removed ? ` ${removed} date${removed === 1 ? "" : "s"} removed.` : ""}${cancelled ? ` ${cancelled} date${cancelled === 1 ? "" : "s"} cancelled — everyone signed up was emailed.` : ""}` };
}

async function tellAddress(dateId: string, title: string, slug: string) {
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, dateId) });
  if (!d?.place) return;
  const rows = await db.select({ email: users.email, id: users.id }).from(classHolds).innerJoin(users, eq(users.id, classHolds.userId)).where(and(eq(classHolds.dateId, dateId), eq(classHolds.status, "signed")));
  const { inbox } = await import("@/lib/inbox");
  for (const r of rows) {
    await inbox(r.id, { kind: "class", title: `Class address for ${title}`, body: d.place, href: `/class/${slug}` });
    try { await sendEmail({ to: r.email, subject: `Class address — ${title}, ${longDay(d.startsAt)}`, eyebrow: "Nearest · Free class", heading: "Here's the class address", lines: [d.place, ...scheduleLines(d)], button: { label: "See my class", url: abs(`/class/${slug}`) } }); } catch (e) { console.error("class address email", e); }
  }
}

/** Publish live: the class shows under Model Calls and anyone can register from its link. */
export async function publishClass(form: FormData) {
  const { user } = await requireMainOwner();
  const c = await seriesById(s(form, "id", 40));
  if (!c) redirect("/admin/free-classes");
  const back = s(form, "back", 200).startsWith(`/admin/free-classes/${c.id}`) ? s(form, "back", 200) : `/admin/free-classes/${c.id}`;
  const problems = await publishProblems(c);
  if (problems.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(`Add ${problems.join(", ")} before publishing.`)}`);
  await db.update(classSeries).set({ status: "published", publishedAt: c.publishedAt ?? new Date(), updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.published", targetType: "class_series", targetId: c.slug, before: c.status, after: "published" });
  // Nearest Classroom: tell enrolled professionals and models (bell + email), once per class.
  const n = await notifyWorkshop(c.id).catch((e) => { console.error("classroom notify", e); return null; });
  if (n && !n.skipped) await logActivity({ actorUserId: user.id, action: "classroom.notified", targetType: "class_series", targetId: c.slug, after: { pros: n.pros, models: n.models } });
  refresh(c.slug);
  redirect(`/admin/free-classes/${c.id}?live=1`);
}

/** Admin → class page: "Tell enrolled members" (sends again even if already sent). */
export async function notifyClassroomMembers(form: FormData) {
  const { user } = await requireMainOwner();
  const c = await seriesById(s(form, "id", 40));
  if (!c) redirect("/admin/free-classes");
  if (c.status !== "published") redirect(`/admin/free-classes/${c.id}?err=${encodeURIComponent("Publish the class first.")}`);
  const n = await notifyWorkshop(c.id, true);
  await logActivity({ actorUserId: user.id, action: "classroom.notified", targetType: "class_series", targetId: c.slug, after: { pros: n.pros, models: n.models, again: true } });
  redirect(`/admin/free-classes/${c.id}?notified=${n.pros + n.models}`);
}

export async function unpublishClass(form: FormData) {
  const { user } = await requireMainOwner();
  const c = await seriesById(s(form, "id", 40));
  if (!c) redirect("/admin/free-classes");
  await db.update(classSeries).set({ status: "draft", updatedAt: new Date() }).where(eq(classSeries.id, c.id));
  await logActivity({ actorUserId: user.id, action: "free_class.unpublished", targetType: "class_series", targetId: c.slug, before: c.status, after: "draft" });
  refresh(c.slug);
  if (s(form, "back", 40) === "signups") redirect(`/admin/classroom?msg=${encodeURIComponent(`${c.title} was taken offline — it no longer shows anywhere.`)}`);
  redirect(`/admin/free-classes/${c.id}`);
}

const back = (seriesId: string, dateId?: string) => `/admin/free-classes/${seriesId}${dateId ? `?date=${dateId}` : ""}#roster`;

export async function cancelClassDate(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm — everyone on this date is emailed." };
  const id = s(form, "dateId", 40);
  const reason = s(form, "reason", 300);
  const n = await cancelDate(id, reason);
  await logActivity({ actorUserId: user.id, action: "free_class.date_cancelled", targetType: "class_date", targetId: id, after: { reason, told: n } });
  refresh();
  return { ok: `Cancelled. ${n} ${n === 1 ? "person was" : "people were"} emailed.` };
}

/** Owner releases someone's seat. */
export async function releaseHold(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const [row] = await db.update(classHolds).set({ status: "released", releasedAt: new Date(), releaseReason: "Released by Nearest" })
    .where(and(eq(classHolds.id, id), inArray(classHolds.status, ["held", "ready", "waiver", "signed", "standby"]))).returning();
  if (row) await logActivity({ actorUserId: user.id, action: "free_class.released", targetType: "class_hold", targetId: id, before: "active", after: "released" });
  refresh();
  redirect(row ? back(row.seriesId, row.dateId) : "/admin/free-classes");
}

/** Check-in at class. Models without a signed waiver can't be checked in. */
export async function checkInAction(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const h = await db.query.classHolds.findFirst({ where: eq(classHolds.id, id) });
  if (!h) redirect("/admin/free-classes");
  const r = await checkIn(id);
  if ("ok" in r) await logActivity({ actorUserId: user.id, action: "free_class.checked_in", targetType: "class_hold", targetId: id, after: "checked in" });
  refresh();
  const err = "error" in r ? String(r.error ?? "") : "";
  redirect(`${back(h.seriesId, h.dateId).replace("#roster", "")}${err ? `&err=${encodeURIComponent(err)}` : ""}#roster`);
}

/** Send the parent/guardian waiver email again. */
export async function resendWaiverAdmin(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const h = await db.query.classHolds.findFirst({ where: eq(classHolds.id, id) });
  if (!h) redirect("/admin/free-classes");
  const r = await sendGuardianWaiver(id);
  if ("ok" in r) await logActivity({ actorUserId: user.id, action: "free_class.waiver_resent", targetType: "class_hold", targetId: id, after: r.to });
  redirect(back(h.seriesId, h.dateId));
}

export async function refundBagAction(form: FormData) {
  const { user } = await requireMainOwner();
  const id = s(form, "holdId", 40);
  const r = await refundBag(id);
  if ("ok" in r) await logActivity({ actorUserId: user.id, action: "free_class.bag_refunded", targetType: "class_hold", targetId: id, before: "paid", after: "refunded" });
  refresh();
}

/** Email everyone signed up for one date. */
export async function emailSunday(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const id = s(form, "dateId", 40);
  const subject = s(form, "subject", 120), body = s(form, "body", 3000);
  if (!subject || !body) return { error: "Write a subject and a message." };
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, id) });
  const c = d ? await seriesById(d.seriesId) : null;
  if (!d || !c) return { error: "That date wasn't found." };
  const rows = await db.select({ email: users.email }).from(classHolds).innerJoin(users, eq(users.id, classHolds.userId)).where(and(eq(classHolds.dateId, id), inArray(classHolds.status, ["signed", "waiver"])));
  let sent = 0;
  for (const r of rows) {
    try { const x = await sendEmail({ to: r.email, subject, eyebrow: `Nearest · ${c.title}`, heading: subject, lines: body.split(/\n+/).filter(Boolean), button: { label: "See my class", url: abs(classPath(c)) } }); if (x.sent) sent++; } catch (e) { console.error("class email", e); }
  }
  await logActivity({ actorUserId: user.id, action: "free_class.emailed", targetType: "class_date", targetId: id, after: { subject, people: rows.length } });
  return { ok: `Sent to ${sent} of ${rows.length} signed-up ${rows.length === 1 ? "person" : "people"}.` };
}

/**
 * Hold spots by hand (2026-12-27, owner: "hold 2 spots on a certain date… it will show on the other side how many is
 * left"). Sets how many spots Nearest holds on one date for one side; they count as taken everywhere people sign up.
 * 0 gives them all back. Never more than the seats left after the people already signed up.
 */
export async function holdClassSpots(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const id = s(form, "dateId", 40);
  const side = s(form, "side", 10) === "pro" ? "pro" : "student";
  const n = int(s(form, "count", 6) || "0");
  if (!(n >= 0 && n <= 500)) return { error: "Type how many spots to hold (0 or more)." };
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, id) });
  if (!d) return { error: "That date isn't there anymore." };
  if (d.status !== "open") return { error: "That date isn't open anymore." };
  const k = (await dateCounts([d.id]))[d.id];
  const seats = side === "pro" ? d.proSeats : d.studentSeats;
  const people = side === "pro" ? k.people.pro : k.people.student;
  const before = side === "pro" ? d.heldPro : d.heldStudent;
  if (n + people > seats) return { error: `Only ${Math.max(0, seats - people)} ${side === "pro" ? "professional seats" : "model spots"} can be held — ${people} of ${seats} are already signed up. Add more seats to the date first if you need more.` };
  // One statement: re-checks the people count at the moment of saving so a sign-up in between can't overfill the date.
  const r = await db.execute<{ id: string }>(sql`update class_dates set ${side === "pro" ? sql`held_pro` : sql`held_student`} = ${n}
    where id = ${d.id}::uuid and status = 'open'
      and ${n} + (select count(*) from class_holds where date_id = ${d.id}::uuid and side = ${side} and status in ('held', 'ready', 'waiver', 'signed')) <= ${seats}
    returning id`);
  if (!r.rows.length) return { error: "Someone just signed up. Check the numbers and try again." };
  await logActivity({ actorUserId: user.id, action: "free_class.spots_held", targetType: "class_date", targetId: d.id, before: { side, held: before }, after: { side, held: n } });
  const series = await seriesById(d.seriesId);
  refresh(series?.slug);
  if (series?.studentSlug) revalidatePath(`/model-call/${series.studentSlug}`);
  const left = seats - people - n;
  return { ok: n === 0 ? `No spots held. ${left} left for ${side === "pro" ? "professionals" : "models"}.` : `Holding ${n}. ${left} left for ${side === "pro" ? "professionals" : "models"} — that's what everyone sees now.` };
}
