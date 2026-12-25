import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, classSeries, classDates, classHolds, categories, cities, users, studentProfiles, professionalProfiles } from "@/db";
import { inbox } from "./inbox";
import { sendEmail } from "./email";
import { fmtDate, fmtTime, money } from "./time";
import { abs } from "./public/site";

/**
 * Free class series (2026-12-25, owner) — The Fluffy Ponytail. Its own link (usenearest.com/fluffy-ponytail), a class
 * every Sunday, free for professionals and students.
 *  - Nothing about accounts changes: people sign in or create their account the normal way, and the normal
 *    verification (students) / approval + ID check (professionals) still decides. Their seat is HELD meanwhile.
 *  - Verified/approved → "You can now sign up" by email; they have 24 hours to come back and sign up, or the seat is
 *    released (they can register again if a seat is open). Everything goes by email — no text messages.
 *  - Professionals: the same First In limit per city + category (5, or 10 after an owner opens the second round).
 *    Held class seats count toward it, so a city never gets more hairdressers than it has spots.
 *  - Professionals may add the optional class bag (items + price set by the owner) — paid by card, picked up at class.
 * No db.transaction (neon-http) — seat limits are checked inside single INSERT … WHERE statements.
 */
export const SERIES_SLUG = "fluffy-ponytail";
export const READY_HOURS = 24;
export const ACTIVE = ["held", "ready", "signed"] as const;
const ACTIVE_SQL = sql.raw(`('held','ready','signed')`);
export const CLASS_COOKIE = "nearest_class";

export type Series = typeof classSeries.$inferSelect;
export type ClassDate = typeof classDates.$inferSelect;
export type Hold = typeof classHolds.$inferSelect;
export type Side = "pro" | "student";

const DEFAULT_DESCRIPTION = "A free hands-on class. Professionals learn the look; students are the models. Every tool, material and the hair is provided.";

export async function hairCategoryId() {
  const c = await db.query.categories.findFirst({ where: sql`lower(${categories.name}) = 'hair'` });
  return c?.id ?? null;
}

/** The series row (made once, as a draft, the first time it's needed). */
export async function ensureSeries(slug = SERIES_SLUG) {
  const found = await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) });
  if (found) return found;
  await db.insert(classSeries).values({ slug, title: "The Fluffy Ponytail", description: DEFAULT_DESCRIPTION, categoryId: await hairCategoryId() }).onConflictDoNothing();
  return (await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) }))!;
}

export async function getSeries(slug = SERIES_SLUG) {
  return (await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) })) ?? null;
}

/** Seats taken per Sunday and side (held + ready + signed). */
export async function dateCounts(dateIds: string[]) {
  const out: Record<string, { pro: number; student: number }> = {};
  for (const id of dateIds) out[id] = { pro: 0, student: 0 };
  if (!dateIds.length) return out;
  const r = await db.execute<{ date_id: string; side: string; n: number }>(sql`select date_id, side, count(*)::int as n from class_holds
    where date_id in (${sql.join(dateIds.map((d) => sql`${d}::uuid`), sql`, `)}) and status in ${ACTIVE_SQL} group by date_id, side`);
  for (const row of r.rows) if (out[row.date_id]) out[row.date_id][row.side === "pro" ? "pro" : "student"] = Number(row.n);
  return out;
}

/** Upcoming open Sundays with seats left for each side. */
export async function upcomingDates(seriesId: string) {
  const rows = await db.select({ d: classDates, city: cities.name }).from(classDates).leftJoin(cities, eq(cities.id, classDates.cityId))
    .where(and(eq(classDates.seriesId, seriesId), eq(classDates.status, "open"), gt(classDates.startsAt, new Date()))).orderBy(asc(classDates.startsAt));
  const k = await dateCounts(rows.map((r) => r.d.id));
  return rows.map((r) => ({ ...r.d, city: r.city, proLeft: Math.max(0, r.d.proSeats - k[r.d.id].pro), studentLeft: Math.max(0, r.d.studentSeats - k[r.d.id].student), proTaken: k[r.d.id].pro, studentTaken: k[r.d.id].student }));
}
export type OpenDate = Awaited<ReturnType<typeof upcomingDates>>[number];

export const dayLabel = (d: Date) => fmtDate(d, { weekday: "short", month: "short", day: "numeric" });
export const longDay = (d: Date) => fmtDate(d, { weekday: "long", month: "long", day: "numeric" });
export const arriveBy = (d: Date) => fmtTime(new Date(d.getTime() - 15 * 60_000));

/* ── Readiness: the normal rules, unchanged ── */

/** Students: verified (not just the temporary school-email access), and parent-approved when under 18. */
export async function studentReady(userId: string) {
  const [u, p] = await Promise.all([db.query.users.findFirst({ where: eq(users.id, userId) }), db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) })]);
  if (!u || u.accountType !== "student" || !p || p.verificationStatus !== "verified") return false;
  const { needsGuardian } = await import("./guardian");
  return !(needsGuardian(u) && p.guardianStatus !== "approved");
}

/** Professionals: profile approved by Nearest and ID verified. */
export async function proReady(userId: string) {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  return Boolean(p && p.reviewStatus === "approved" && p.identityStatus === "verified");
}

export const readyFor = (userId: string, side: Side) => (side === "pro" ? proReady(userId) : studentReady(userId));

/** What's left for this person before they're verified/approved (shown on the held screen). */
export async function whatsLeft(userId: string, side: Side) {
  if (side === "student") {
    const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) });
    if (!p) return { label: "Finish setting up your account", href: "/verify", detail: "" };
    const { verifyStep } = await import("./student");
    const step = await verifyStep(userId, p);
    if (p.verificationStatus === "pending" || p.verificationStatus === "manual_review") return { label: "Get verified", href: step ?? "/verify/status", detail: "Student ID + selfie — in review", waiting: true };
    if (p.verificationStatus === "rejected") return { label: "Get verified", href: "/verify/status", detail: "We couldn't verify you yet — fix it and your spot stays held" };
    if (step) return { label: "Get verified", href: step, detail: "Student ID + selfie" };
    return { label: "Parent approval", href: "/verify/parent", detail: "Waiting for your parent or guardian to approve", waiting: true };
  }
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  const steps = [
    { label: "Setup finished & submitted", done: Boolean(p && p.reviewStatus !== "draft" && p.reviewStatus !== "rejected"), href: "/pro/setup/review" },
    { label: "Nearest approves your profile", done: p?.reviewStatus === "approved", href: "/pro/setup/review", detail: p?.reviewStatus === "rejected" ? "Changes requested — fix your profile" : "Usually within a day" },
    { label: "ID check", done: p?.identityStatus === "verified", href: "/pro/payments", detail: p?.identityStatus === "pending" ? "Nearest is checking your ID" : p?.identityStatus === "rejected" ? "Retake your ID photos" : "ID + live selfie" },
  ];
  return { steps };
}

/* ── City limit (professionals) ── */

/**
 * First In spots for this city + category, counting held class seats from professionals who haven't joined yet.
 * `mine` = this pro already holds a spot here (joined in this city + category, or exempt) — always allowed.
 */
export async function citySpots(cityId: number, categoryId: number, userId?: string | null) {
  const { slotCount, capFor, categoryCap, isCapExempt } = await import("./slots");
  const [city, cap, taken] = await Promise.all([
    db.query.cities.findFirst({ where: eq(cities.id, cityId) }),
    userId ? capFor(userId, cityId, categoryId) : categoryCap(cityId, categoryId),
    slotCount(cityId, categoryId),
  ]);
  let mine = false;
  if (userId) {
    const without = await slotCount(cityId, categoryId, userId);
    mine = without < taken;
    const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
    if (p && (await isCapExempt(p))) mine = true;
  }
  const holds = await classCityHolds(cityId, userId);
  return { cityId, city: city?.name ?? "your city", cap, taken, holds, left: Math.max(0, cap - taken - holds), mine };
}

/** Professionals who haven't joined yet but hold a class seat counted in this city. */
async function classCityHolds(cityId: number, excludeUserId?: string | null) {
  const r = await db.execute<{ n: number }>(sql`select count(distinct h.user_id)::int as n from class_holds h
    join class_dates d on d.id = h.date_id
    join professional_profiles p on p.user_id = h.user_id
    where h.side = 'pro' and h.city_id = ${cityId} and h.status in ${ACTIVE_SQL} and d.status = 'open' and d.starts_at > now()
      and (${excludeUserId ?? null}::uuid is null or h.user_id <> ${excludeUserId ?? null}::uuid)
      and p.entry_paid_at is null and not (p.review_status = 'approved' and p.searchable) and p.placement_released_at is null`);
  return Number(r.rows[0]?.n ?? 0);
}

/** A pro's city: where they joined, else their profile city. Null until they've told us (ZIP on the class page). */
export async function proCityId(userId: string) {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  return p?.slotCityId ?? p?.cityId ?? null;
}

/** ZIP → a Nearest city (made if new, same as Join). */
export async function cityFromZip(zip: string): Promise<{ id: number; name: string } | { error: string }> {
  if (!/^\d{5}$/.test(zip)) return { error: "Enter your 5-digit ZIP code." };
  const { lookupZip, findOrCreateCounty, findOrCreateCity } = await import("./places");
  const z = await lookupZip(zip);
  if ("error" in z) return { error: z.error };
  if (!z.county) return { error: "We couldn't confirm that ZIP code right now. Try again in a minute." };
  const county = await findOrCreateCounty(z.state, z.county);
  const { city } = await findOrCreateCity(z.state, z.city, county.id);
  return { id: city.id, name: city.name };
}

/* ── Holds ── */

/** This person's hold in the series: an active one first, else the most recent. */
export async function myHold(userId: string, seriesId: string) {
  const rows = await db.select({ h: classHolds, d: classDates }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .where(and(eq(classHolds.userId, userId), eq(classHolds.seriesId, seriesId))).orderBy(desc(classHolds.createdAt)).limit(10);
  const active = rows.find((r) => (ACTIVE as readonly string[]).includes(r.h.status) && r.d.status === "open" && r.d.endsAt.getTime() > Date.now());
  return active ?? rows.find((r) => r.d.status === "cancelled" && r.h.status === "cancelled" && r.d.startsAt.getTime() > Date.now()) ?? rows[0] ?? null;
}

export type HoldResult = { ok: true; holdId: string; status: string } | { error: string; full?: "city" | "date"; city?: { id: number; name: string } };

/**
 * Hold (or, when they're already verified/approved and agreed, sign up for) one Sunday. Seats per side and the
 * professional city limit are checked inside one INSERT … WHERE so two people can't take the last seat.
 */
export async function createHold(o: { userId: string; side: Side; dateId: string; cityId?: number | null; signNow?: boolean }): Promise<HoldResult> {
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, o.dateId) });
  if (!d || d.status !== "open" || d.startsAt.getTime() <= Date.now()) return { error: "That Sunday isn't open anymore. Pick another Sunday." };
  const series = await db.query.classSeries.findFirst({ where: eq(classSeries.id, d.seriesId) });
  if (!series || series.status !== "published") return { error: "Registration isn't open yet." };
  const other = await myHold(o.userId, series.id);
  if (other && (ACTIVE as readonly string[]).includes(other.h.status) && other.d.id !== d.id && other.d.status === "open") return { error: `You already have a spot on ${dayLabel(other.d.startsAt)}. Give that one up first if you'd like a different Sunday.` };
  if (other && other.d.id === d.id && (ACTIVE as readonly string[]).includes(other.h.status)) return { ok: true, holdId: other.h.id, status: other.h.status };

  let cityId: number | null = null;
  let cityRoom = sql`true`;
  if (o.side === "pro") {
    cityId = (await proCityId(o.userId)) ?? o.cityId ?? null;
    if (!cityId) return { error: "Enter your ZIP code so we can check your city." };
    const cat = series.categoryId ?? (await hairCategoryId());
    if (cat) {
      const s = await citySpots(cityId, cat, o.userId);
      if (!s.mine) {
        const room = s.cap - s.taken;
        if (room - s.holds <= 0) return { error: `${s.city} is full for this class right now — all ${s.cap} First In spots are taken.`, full: "city", city: { id: cityId, name: s.city } };
        cityRoom = sql`(select count(distinct h.user_id) from class_holds h join class_dates cd on cd.id = h.date_id join professional_profiles p on p.user_id = h.user_id
          where h.side = 'pro' and h.city_id = ${cityId} and h.status in ${ACTIVE_SQL} and cd.status = 'open' and cd.starts_at > now() and h.user_id <> ${o.userId}::uuid
            and p.entry_paid_at is null and not (p.review_status = 'approved' and p.searchable) and p.placement_released_at is null) < ${room}`;
      }
    }
  }
  const seats = o.side === "pro" ? d.proSeats : d.studentSeats;
  const now = new Date();
  const status = o.signNow ? "signed" : "held";
  const r = await db.execute<{ id: string; status: string }>(sql`
    insert into class_holds (date_id, series_id, user_id, side, city_id, status, ready_at, signed_at, consent_at, created_at)
    select ${d.id}::uuid, ${series.id}::uuid, ${o.userId}::uuid, ${o.side}, ${cityId}, ${status},
      ${o.signNow ? now : null}, ${o.signNow ? now : null}, ${o.signNow ? now : null}, now()
    where (select count(*) from class_holds where date_id = ${d.id}::uuid and side = ${o.side} and status in ${ACTIVE_SQL}) < ${seats}
      and ${cityRoom}
    on conflict (date_id, user_id) do update set status = excluded.status, side = excluded.side, city_id = excluded.city_id,
      ready_at = excluded.ready_at, deadline_at = null, signed_at = excluded.signed_at, consent_at = excluded.consent_at,
      released_at = null, release_reason = null, reminder_at = null, created_at = now()
      where class_holds.status not in ${ACTIVE_SQL}
    returning id, status`);
  const row = r.rows[0];
  if (!row) {
    const k = (await dateCounts([d.id]))[d.id];
    if ((o.side === "pro" ? k.pro : k.student) >= seats) return { error: `${dayLabel(d.startsAt)} is full for ${o.side === "pro" ? "professionals" : "students"}. Pick another Sunday.`, full: "date" };
    return { error: "Your city just filled up for this class. Join the waitlist and we'll email you if a spot opens.", full: "city", city: cityId ? { id: cityId, name: (await db.query.cities.findFirst({ where: eq(cities.id, cityId) }))?.name ?? "your city" } : undefined };
  }
  const title = series.title;
  if (status === "signed") await announceSigned(row.id);
  else await inbox(o.userId, { kind: "class", title: `Your ${title} spot is being held`, body: "We'll email you when you're verified. Then you'll have 24 hours to sign up.", href: `/${series.slug}` });
  return { ok: true, holdId: row.id, status: row.status };
}

/** Verified/approved since they registered → ready, 24 hours to sign up (email + bell). One person, or everyone. */
export async function promoteHolds(userId?: string) {
  const rows = await db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds)
    .innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(and(eq(classHolds.status, "held"), eq(classDates.status, "open"), gt(classDates.startsAt, new Date()), ...(userId ? [eq(classHolds.userId, userId)] : [])));
  let n = 0;
  for (const r of rows) {
    if (!(await readyFor(r.h.userId, r.h.side as Side))) continue;
    const deadline = new Date(Date.now() + READY_HOURS * 3600_000);
    const [upd] = await db.update(classHolds).set({ status: "ready", readyAt: new Date(), deadlineAt: deadline }).where(and(eq(classHolds.id, r.h.id), eq(classHolds.status, "held"))).returning();
    if (!upd) continue;
    n++;
    const u = await db.query.users.findFirst({ where: eq(users.id, r.h.userId) });
    const word = r.h.side === "pro" ? "approved" : "verified";
    const link = abs(`/${r.s.slug}`);
    await inbox(r.h.userId, { kind: "class", title: `You can now sign up for ${r.s.title}`, body: `You're ${word}. Your spot is held for 24 hours.`, href: `/${r.s.slug}` });
    try {
      await sendEmail({ to: u?.email, subject: `You can now sign up for ${r.s.title}`, eyebrow: "Nearest · Free class", heading: `You're ${word}${u?.firstName ? `, ${u.firstName}` : ""}!`,
        lines: [`Your spot in ${r.s.title} on ${longDay(r.d.startsAt)} is being held for you.`, `You have 24 hours (until ${fmtDate(deadline, { weekday: "short", month: "short", day: "numeric" })} at ${fmtTime(deadline)}) to sign up. If you don't, your spot is released.`, "Can't go? Just ignore this email and your spot goes to someone else."],
        button: { label: "Sign up for the class", url: link } });
    } catch (e) { console.error("class ready email", e); }
  }
  return n;
}

/** The official sign-up (after the 24-hour email). Returns a bag checkout URL when they added the bag. */
export async function signUp(o: { holdId: string; userId: string; consent: boolean; bag: boolean }): Promise<{ ok: true; checkout?: string } | { error: string }> {
  if (!o.consent) return { error: "Tick the box to agree to the class rules and photos." };
  await promoteHolds(o.userId);
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(and(eq(classHolds.id, o.holdId), eq(classHolds.userId, o.userId))).limit(1))[0];
  if (!row) return { error: "We couldn't find your spot." };
  if (row.h.status === "held") return { error: "Your spot is held until you're verified. We'll email you as soon as you are." };
  if (row.h.status !== "ready" && row.h.status !== "signed") return { error: "Your spot was released. Register again if a seat is open." };
  if (row.h.status === "ready") {
    const [upd] = await db.update(classHolds).set({ status: "signed", signedAt: new Date(), consentAt: new Date() })
      .where(and(eq(classHolds.id, row.h.id), eq(classHolds.status, "ready"), gt(classHolds.deadlineAt, new Date()))).returning();
    if (!upd) return { error: "Your 24 hours ran out and your spot was released. Register again if a seat is open." };
    await announceSigned(row.h.id);
  }
  if (o.bag && row.h.side === "pro") {
    const url = await bagCheckout(row.h.id, o.userId);
    if ("error" in url) return { ok: true };
    return { ok: true, checkout: url.url };
  }
  return { ok: true };
}

/** Email + bell after someone is officially signed up. */
async function announceSigned(holdId: string) {
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries, city: cities.name }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classHolds.id, holdId)).limit(1))[0];
  if (!row) return;
  const u = await db.query.users.findFirst({ where: eq(users.id, row.h.userId) });
  await inbox(row.h.userId, { kind: "class", title: `You're signed up for ${row.s.title}`, body: `${dayLabel(row.d.startsAt)} · ${fmtTime(row.d.startsAt)} · tap for the address`, href: `/${row.s.slug}` });
  try {
    await sendEmail({ to: u?.email, subject: `You're signed up — ${row.s.title}, ${dayLabel(row.d.startsAt)}`, eyebrow: "Nearest · Free class", heading: "You have officially been signed up for the class.",
      lines: [`When: ${longDay(row.d.startsAt)} · ${fmtTime(row.d.startsAt)} (arrive by ${arriveBy(row.d.startsAt)})`, `Where: ${row.d.place || row.city || "We'll email the address before class"}`, "Everything is provided: tools, materials and hair.", "Can't make it? Give up your spot from the class page so someone else can come."],
      button: { label: "See my class", url: abs(`/${row.s.slug}`) } });
  } catch (e) { console.error("class signed email", e); }
}

/** Give up a seat (held, ready or signed). A paid bag stays theirs to pick up at a class. */
export async function giveUp(holdId: string, userId: string) {
  const [row] = await db.update(classHolds).set({ status: "given_up", releasedAt: new Date(), releaseReason: "Gave up the spot" })
    .where(and(eq(classHolds.id, holdId), eq(classHolds.userId, userId), inArray(classHolds.status, [...ACTIVE]))).returning();
  return Boolean(row);
}

/* ── The optional class bag (professionals) ── */

export async function bagsSold(seriesId: string) {
  const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from class_holds where series_id = ${seriesId}::uuid and bag_status in ('paid', 'pending')`);
  return Number(r.rows[0]?.n ?? 0);
}

/** The bag is on, priced, and not sold out. */
export async function bagAvailable(s: Series) {
  if (!s.bagOn || !s.bagPriceCents || s.bagPriceCents <= 0) return false;
  if (s.bagCount != null && (await bagsSold(s.id)) >= s.bagCount) return false;
  return true;
}

export async function bagCheckout(holdId: string, userId: string): Promise<{ url: string } | { error: string }> {
  const row = (await db.select({ h: classHolds, s: classSeries }).from(classHolds).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).where(and(eq(classHolds.id, holdId), eq(classHolds.userId, userId))).limit(1))[0];
  if (!row || row.h.side !== "pro" || row.h.status !== "signed") return { error: "Sign up for the class first." };
  if (row.h.bagStatus === "paid") return { error: "Your bag is already paid." };
  if (!(await bagAvailable(row.s)) && row.h.bagStatus !== "pending") return { error: "The class bag isn't available right now." };
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const price = row.s.bagPriceCents!;
  await db.update(classHolds).set({ bagStatus: "pending", bagCents: price }).where(eq(classHolds.id, holdId));
  const { stripe } = await import("./stripe");
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: price, product_data: { name: `${row.s.title} class bag — pick up at class` } } }],
    ...(u?.email ? { customer_email: u.email } : {}),
    metadata: { kind: "classbag", holdId },
    payment_intent_data: { metadata: { kind: "classbag", holdId } },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: `${abs(`/${row.s.slug}`)}?bag=done&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: abs(`/${row.s.slug}?bag=cancelled`),
  }, { idempotencyKey: `classbag-${holdId}-${Math.floor(Date.now() / 60_000)}` });
  await db.update(classHolds).set({ bagSession: session.id }).where(eq(classHolds.id, holdId));
  return { url: session.url! };
}

/** Bag paid (success page or webhook). Idempotent. */
export async function confirmBag(sessionId: string) {
  const { stripe } = await import("./stripe");
  const s = await stripe().checkout.sessions.retrieve(sessionId);
  if (s.payment_status !== "paid" || s.metadata?.kind !== "classbag") return false;
  const holdId = String(s.metadata.holdId ?? "");
  const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null;
  const [row] = await db.update(classHolds).set({ bagStatus: "paid", bagPaidAt: new Date(), bagPaymentIntent: pi, bagCents: s.amount_total ?? undefined })
    .where(and(eq(classHolds.id, holdId), sql`${classHolds.bagStatus} <> 'paid'`)).returning();
  if (!row) return true;
  const series = await db.query.classSeries.findFirst({ where: eq(classSeries.id, row.seriesId) });
  const u = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
  await inbox(row.userId, { kind: "class", title: "Your class bag is paid", body: "Pick it up at check-in.", href: `/${series?.slug ?? SERIES_SLUG}` });
  try { await sendEmail({ to: u?.email, subject: `Class bag receipt — ${series?.title ?? "class"}`, eyebrow: "Nearest · Free class", heading: "Your class bag is paid.", lines: [`Paid ${money(s.amount_total ?? row.bagCents ?? 0)}.`, "Pick it up at check-in."] }); } catch (e) { console.error("bag email", e); }
  return true;
}

/** Owner: refund a paid bag (by card, through Stripe). */
export async function refundBag(holdId: string) {
  const h = await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) });
  if (!h || h.bagStatus !== "paid" || !h.bagPaymentIntent) return { error: "Nothing to refund." };
  const { stripe } = await import("./stripe");
  await stripe().refunds.create({ payment_intent: h.bagPaymentIntent }, { idempotencyKey: `classbag-refund-${h.id}` });
  await db.update(classHolds).set({ bagStatus: "refunded" }).where(eq(classHolds.id, h.id));
  return { ok: true as const };
}

/* ── Owner: cancel a Sunday ── */

export async function cancelDate(dateId: string, reason: string) {
  const [d] = await db.update(classDates).set({ status: "cancelled", cancelReason: reason || null }).where(and(eq(classDates.id, dateId), eq(classDates.status, "open"))).returning();
  if (!d) return 0;
  const series = await db.query.classSeries.findFirst({ where: eq(classSeries.id, d.seriesId) });
  const held = await db.update(classHolds).set({ status: "cancelled", releasedAt: new Date(), releaseReason: "Sunday cancelled" })
    .where(and(eq(classHolds.dateId, dateId), inArray(classHolds.status, [...ACTIVE]))).returning();
  for (const h of held) {
    const u = await db.query.users.findFirst({ where: eq(users.id, h.userId) });
    await inbox(h.userId, { kind: "class", title: `${dayLabel(d.startsAt)} was cancelled`, body: "Pick another Sunday — your account stays ready.", href: `/${series?.slug ?? SERIES_SLUG}` });
    try {
      await sendEmail({ to: u?.email, subject: `Cancelled: ${series?.title ?? "class"} on ${dayLabel(d.startsAt)}`, eyebrow: "Nearest · Free class", heading: "This Sunday was cancelled",
        lines: [`We're sorry — ${longDay(d.startsAt)} is cancelled.${reason ? ` ${reason}` : ""}`, "You can register for another Sunday.", ...(h.bagStatus === "paid" ? ["Your class bag is still yours — pick it up at the Sunday you choose, or reply and we'll refund it."] : [])],
        button: { label: "Register for another Sunday", url: abs(`/${series?.slug ?? SERIES_SLUG}`) } });
    } catch (e) { console.error("class cancel email", e); }
  }
  return held.length;
}

/* ── Cron (every 15 minutes) ── */

export async function runClassSeries() {
  const promoted = await promoteHolds();
  // 24 hours ran out → released (they can register again if a seat is open).
  const expired = await db.update(classHolds).set({ status: "released", releasedAt: new Date(), releaseReason: "24 hours passed" })
    .where(and(eq(classHolds.status, "ready"), sql`${classHolds.deadlineAt} < now()`)).returning();
  for (const h of expired) {
    const [d, s, u] = await Promise.all([db.query.classDates.findFirst({ where: eq(classDates.id, h.dateId) }), db.query.classSeries.findFirst({ where: eq(classSeries.id, h.seriesId) }), db.query.users.findFirst({ where: eq(users.id, h.userId) })]);
    await inbox(h.userId, { kind: "class", title: `Your ${s?.title ?? "class"} spot was released`, body: "You didn't sign up within 24 hours. You can register again if a spot is open.", href: `/${s?.slug ?? SERIES_SLUG}` });
    try {
      await sendEmail({ to: u?.email, subject: `Your ${s?.title ?? "class"} spot was released`, eyebrow: "Nearest · Free class", heading: "Your spot was released.",
        lines: [`You didn't sign up within 24 hours, so your spot for ${d ? longDay(d.startsAt) : "that Sunday"} went back to the class.`, "You can still register again if a spot is open."], button: { label: "Register again", url: abs(`/${s?.slug ?? SERIES_SLUG}`) } });
    } catch (e) { console.error("class released email", e); }
  }
  // Holds still waiting when the class starts are released quietly; finished Sundays are done.
  await db.execute(sql`update class_holds h set status = 'released', released_at = now(), release_reason = 'Class started'
    from class_dates d where d.id = h.date_id and h.status in ('held', 'ready') and d.starts_at < now()`);
  await db.execute(sql`update class_dates set status = 'done' where status = 'open' and ends_at < now() - interval '12 hours'`);
  // Reminder the day before (once).
  const soon = await db.select({ h: classHolds, d: classDates, s: classSeries, city: cities.name }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).leftJoin(cities, eq(cities.id, classDates.cityId))
    .where(and(eq(classHolds.status, "signed"), sql`${classHolds.reminderAt} is null`, eq(classDates.status, "open"), sql`${classDates.startsAt} between now() and now() + interval '30 hours'`));
  for (const r of soon) {
    const [upd] = await db.update(classHolds).set({ reminderAt: new Date() }).where(and(eq(classHolds.id, r.h.id), sql`${classHolds.reminderAt} is null`)).returning();
    if (!upd) continue;
    const u = await db.query.users.findFirst({ where: eq(users.id, r.h.userId) });
    try {
      await sendEmail({ to: u?.email, subject: `Tomorrow: ${r.s.title} at ${fmtTime(r.d.startsAt)}`, eyebrow: "Nearest · Free class", heading: `See you tomorrow${u?.firstName ? `, ${u.firstName}` : ""}.`,
        lines: [`${longDay(r.d.startsAt)} · ${fmtTime(r.d.startsAt)} (arrive by ${arriveBy(r.d.startsAt)})`, r.d.place || r.city || "", "Can't make it anymore? Give up your spot so someone else can come."].filter(Boolean),
        button: { label: "See my class", url: abs(`/${r.s.slug}`) } });
    } catch (e) { console.error("class reminder", e); }
  }
  return { promoted, released: expired.length, reminded: soon.length };
}

/* ── Registration cookie (signed-out visitors: remembered through sign-up) ── */

export type ClassCookie = { d: string; s: Side; c?: number | null; w?: boolean };

export async function readClassCookie(): Promise<ClassCookie | null> {
  try {
    const v = (await cookies()).get(CLASS_COOKIE)?.value;
    if (!v) return null;
    const j = JSON.parse(decodeURIComponent(v)) as ClassCookie;
    if (!j || (j.s !== "pro" && j.s !== "student") || (!j.w && !/^[0-9a-f-]{36}$/.test(String(j.d)))) return null;
    return j;
  } catch { return null; }
}

/** Where to send someone right after their account is made: back to the class to hold their seat. */
export async function classAfterAccount(): Promise<string | null> {
  return (await readClassCookie()) ? `/${SERIES_SLUG}/hold` : null;
}

/** Google Calendar link for a signed-up Sunday. */
export function calendarLink(title: string, d: ClassDate, where: string) {
  const f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(d.startsAt)}/${f(d.endsAt)}&location=${encodeURIComponent(where)}&details=${encodeURIComponent("Nearest free class. Everything is provided.")}`;
}

/** Owner: roster for one Sunday. */
export async function roster(dateId: string) {
  return db.select({ h: classHolds, first: users.firstName, last: users.lastName, email: users.email, city: cities.name }).from(classHolds)
    .innerJoin(users, eq(users.id, classHolds.userId)).leftJoin(cities, eq(cities.id, classHolds.cityId))
    .where(eq(classHolds.dateId, dateId)).orderBy(asc(classHolds.side), asc(classHolds.createdAt));
}

/** Owner: hair spots by city (joined pros + held class seats) — only cities with anyone in them. */
export async function citiesFilling(categoryId: number) {
  const r = await db.execute<{ city_id: number }>(sql`select distinct x.city_id from (
      select h.city_id from class_holds h join class_dates d on d.id = h.date_id where h.side = 'pro' and h.city_id is not null and h.status in ${ACTIVE_SQL} and d.starts_at > now()
      union select p.slot_city_id from professional_profiles p where p.slot_category_id = ${categoryId} and p.slot_city_id is not null and p.entry_paid_at is not null
    ) x where x.city_id is not null limit 300`);
  const out = [];
  for (const row of r.rows) out.push(await citySpots(Number(row.city_id), categoryId));
  return out.sort((a, b) => b.taken + b.holds - (a.taken + a.holds) || a.city.localeCompare(b.city));
}
