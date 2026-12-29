import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, classSeries, classDates, classHolds, classWaivers, categories, cities, users, studentProfiles, professionalProfiles } from "@/db";
import { inbox } from "./inbox";
import { sendEmail } from "./email";
import { fmtDate, fmtTime, money } from "./time";
import { abs } from "./public/site";

/**
 * Free classes (2026-12-25, owner). The owner sets up any number of free classes in Admin → Free classes; each gets
 * its own link automatically (usenearest.com/class/<slug>) and any number of dates. Free for professionals and students.
 *  - Nothing about accounts changes: people sign in or create their account the normal way, and the normal
 *    verification (students) / approval + ID check (professionals) still decides. Their seat is HELD meanwhile.
 *  - Verified/approved → "You can now sign up" by email; they have 24 hours to come back and sign up, or the seat is
 *    released (they can register again if a seat is open). Everything goes by email — no text messages.
 *  - Professionals: the same First In limit per city + category (5, or 10 after an owner opens the second round).
 *    Held class seats count toward it, so a city never gets more hairdressers than it has spots.
 *  - Professionals may add the optional class bag (items + price set by the owner) — paid by card, picked up at class.
 *  - Every model signs the class waiver before attending (themselves at 18+, a parent/guardian under 18); their seat
 *    stays "waiver" (pending) until it's signed, and nobody checks in without it.
 * No db.transaction (neon-http) — seat limits are checked inside single INSERT … WHERE statements.
 */
export const SERIES_SLUG = "fluffy-ponytail"; // the first class (its old link /fluffy-ponytail still works)
export const READY_HOURS = 24;
export const ACTIVE = ["held", "ready", "waiver", "signed"] as const;
/** ACTIVE + non-student standby seats (standby never counts against the seats). */
export const WITH_STANDBY = [...ACTIVE, "standby"] as const;
const ACTIVE_SQL = sql.raw(`('held','ready','waiver','signed')`);
export const DEFAULT_INCLUDED = ["Complimentary class admission", "Complimentary model service", "Hair included", "Products included", "Tools provided during class", "Portfolio content included"];
export const NO_PURCHASE = "Professionals and models are not required to purchase any products or equipment to participate.";
/** What students (models) see as included — never the class-only items (admission, model service, tools). */
export const STUDENT_INCLUDED = ["Hair included", "Products included", "Portfolio content included"];
export const STUDENT_NO_PURCHASE = "This model call is complimentary — you don't need to buy any products or hair to take part.";
export const DEFAULT_PRO_EXPECT = "Your model is a Nearest student who has signed the class waiver, including consent to photos, video and promotional use. They arrive at check-in for before photos and stay through the finished-look photos and model lineup.";
export const DEFAULT_STUDENT_BRING = "Nothing to buy — this model call is complimentary. Just bring yourself and arrive on time for check-in and before photos.";
export const DEFAULT_AFTER = "Finished-look photography, synchronized model lineup and video recordings.";
/** Shown under About this model call when the owner hasn't written her own (owner's wording, 2026-12-27). */
export const DEFAULT_MODEL_GETS = "This model call is complimentary. It's free. You take part as a model in a hands-on hair class, and by sitting in the chair you help a hairstylist learn a new skill and build their portfolio.";
/** Non-student models on standby (owner's wording, 2026-12-27). */
export const STANDBY_TEXT = "Students get priority. You'll be on standby. You can get a guaranteed confirmed seat by bringing a student, or by having a student or hairstylist registered for the class.";
export const INVITE_COOKIE = "nearest_class_with";
/** Each side has its own link: professionals /class/<slug>, students (models) /model-call/<studentSlug>. */
export const classPath = (s: { slug: string; studentSlug?: string | null }, side?: string | null) =>
  side === "student" ? `/model-call/${s.studentSlug || s.slug}` : `/class/${s.slug}`;
export const CLASS_COOKIE = "nearest_class";

export type Series = typeof classSeries.$inferSelect;

/** Who may be a model in a free class (owner, 2026-12-25). Decides the browsing sections and who can register. */
export type Eligibility = "students" | "nonstudents" | "everyone";
export const ELIGIBILITY: { id: Eligibility; label: string }[] = [
  { id: "students", label: "Students first — non-students on standby" },
  { id: "nonstudents", label: "Non-students only" },
  { id: "everyone", label: "Open to everyone" },
];
export const eligibilityOf = (s: { eligibility?: string | null }): Eligibility => (s.eligibility === "nonstudents" || s.eligibility === "everyone" ? s.eligibility : "students");
/** Shown in this browsing section? seer "student" = I'm a student, "nonstudent" = I'm not a student. */
export const shownTo = (s: { eligibility?: string | null }, seer: "student" | "nonstudent") => {
  const e = eligibilityOf(s);
  // Non-students see every class (students-first classes put them on standby, 2026-12-27).
  return e === "everyone" || (seer === "student" ? e === "students" : true);
};
/** Students-first class + a non-student account = a standby seat (doesn't take a student's spot). */
export const standbyFor = (s: { eligibility?: string | null }, accountType: string | null | undefined) => accountType === "customer" && eligibilityOf(s) === "students";
/** Why this account can't be a model in this class (null = it can). Anyone can still view and share the link. */
export function modelProblem(s: { eligibility?: string | null }, accountType: string | null | undefined) {
  const e = eligibilityOf(s);
  if (accountType === "student") return e === "nonstudents" ? "This model call is for non-students only." : null;
  if (accountType === "customer") return null; // students-first classes: on standby (standbyFor)
  if (accountType === "professional") return "You're signed in as a professional — register on the professional class link.";
  return "This model call is for Nearest members.";
}
type SideRow = { title: string; studentTitle?: string | null };
/** The name each side sees: students see the model call name (studentTitle), pros the class name. */
export const titleFor = (s: SideRow, side?: string | null) => (side === "student" && s.studentTitle?.trim() ? s.studentTitle.trim() : s.title);
export const includedFor = (s: Series, side?: string | null) => (side === "student" ? (s.studentIncluded ?? STUDENT_INCLUDED) : s.included);
/** Students see What to bring; professionals never do (they see What to expect from your student model instead). */
export const bringFor = (s: Series, side?: string | null) => (side === "student" ? (s.studentBring?.trim() || DEFAULT_STUDENT_BRING) : null);
export const expectFor = (s: Series) => s.proExpect?.trim() || DEFAULT_PRO_EXPECT;
export type ClassDate = typeof classDates.$inferSelect;
export type Hold = typeof classHolds.$inferSelect;
export type Side = "pro" | "student";

const DEFAULT_DESCRIPTION = "A free hands-on class. Professionals learn the look; students are the models. Every tool, material and the hair is provided.";

export async function hairCategoryId() {
  const c = await db.query.categories.findFirst({ where: sql`lower(${categories.name}) = 'hair'` });
  return c?.id ?? null;
}

/** The first class row (made once, as a draft, the first time it's needed), with the newer fields filled in. */
export async function ensureSeries(slug = SERIES_SLUG) {
  let found = await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) });
  if (!found) {
    const hair = await hairCategoryId();
    await db.insert(classSeries).values({ slug, title: "The Fluffy Ponytail", description: DEFAULT_DESCRIPTION, categoryId: hair, categoryIds: hair ? [hair] : [], included: DEFAULT_INCLUDED, afterClass: DEFAULT_AFTER }).onConflictDoNothing();
    found = (await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) }))!;
  }
  if (!found.included.length && found.sponsored && !found.afterClass) {
    const hair = found.categoryId ?? (await hairCategoryId());
    const [upd] = await db.update(classSeries).set({ included: DEFAULT_INCLUDED, afterClass: DEFAULT_AFTER, categoryIds: found.categoryIds.length ? found.categoryIds : hair ? [hair] : [] }).where(eq(classSeries.id, found.id)).returning();
    found = upd ?? found;
  }
  if (found.afterClass?.endsWith(" for consenting participants.")) {
    await db.execute(sql`update class_series set after_class = ${DEFAULT_AFTER} where after_class like '% for consenting participants.'`);
    found = { ...found, afterClass: DEFAULT_AFTER };
  }
  if (slug === SERIES_SLUG && found.studentTitle == null) {
    const [upd] = await db.update(classSeries).set({ studentTitle: "Signature Fluffy Ponytail", studentSlug: "signature-fluffy-ponytail" }).where(and(eq(classSeries.id, found.id), sql`${classSeries.studentTitle} is null`)).returning();
    found = upd ?? found;
  }
  if (found.studentTitle?.trim() && !found.studentSlug) {
    const [upd] = await db.update(classSeries).set({ studentSlug: await studentSlugFor(found.studentTitle, found.id) }).where(eq(classSeries.id, found.id)).returning();
    found = upd ?? found;
  }
  return found;
}

export async function getSeries(slug = SERIES_SLUG) {
  if (slug === SERIES_SLUG) return ensureSeries();
  return (await db.query.classSeries.findFirst({ where: eq(classSeries.slug, slug) })) ?? null;
}

export async function seriesById(id: string) {
  return /^[0-9a-f-]{36}$/.test(id) ? ((await db.query.classSeries.findFirst({ where: eq(classSeries.id, id) })) ?? null) : null;
}

export async function allSeries() {
  await ensureSeries();
  return db.select().from(classSeries).orderBy(desc(classSeries.createdAt));
}

export async function publishedSeries() {
  await ensureSeries();
  return db.select().from(classSeries).where(eq(classSeries.status, "published")).orderBy(asc(classSeries.createdAt));
}

/** A link name from the title: "The Fluffy Ponytail" → "fluffy-ponytail" (unique; -2, -3… if taken). */
export async function slugFor(title: string) {
  let base = title.toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "class";
  if (base === "waiver") base = "waiver-class"; // /class/waiver/<token> is the parent's waiver page
  for (let i = 1; i < 50; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    if (!(await db.query.classSeries.findFirst({ where: eq(classSeries.slug, s) }))) return s;
  }
  return `${base}-${Date.now()}`;
}

/** The students' link name, from the model call name ("signature-fluffy-ponytail"); never the same as another class's. */
export async function studentSlugFor(name: string, exceptId?: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "model-call";
  for (let i = 1; i < 50; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    const hit = await db.query.classSeries.findFirst({ where: eq(classSeries.studentSlug, s) });
    if (!hit || hit.id === exceptId) return s;
  }
  return `${base}-${Date.now()}`;
}

/** A class by its students' link (older classes without one answer to their class link name too). */
export async function getSeriesForStudents(slug: string) {
  await ensureSeries();
  return (await db.query.classSeries.findFirst({ where: eq(classSeries.studentSlug, slug) }))
    ?? (await db.query.classSeries.findFirst({ where: and(eq(classSeries.slug, slug), sql`${classSeries.studentSlug} is null`) })) ?? null;
}

/** What blocks publishing a class. */
export async function publishProblems(s: Series) {
  const out: string[] = [];
  if (!s.title.trim()) out.push("a class name");
  if (!s.photos.length) out.push("at least one photo");
  const dates = await upcomingDates(s.id);
  if (!dates.length) out.push("at least one upcoming date");
  return out;
}

/** Seats taken per Sunday and side (held + ready + signed). */
/**
 * Spots taken per date and side = people holding a seat + spots the owner holds by hand (held_pro / held_student,
 * 2026-12-27). `held` is the owner's part on its own; `people` is everyone else.
 */
export async function dateCounts(dateIds: string[]) {
  const out: Record<string, { pro: number; student: number; held: { pro: number; student: number }; people: { pro: number; student: number } }> = {};
  for (const id of dateIds) out[id] = { pro: 0, student: 0, held: { pro: 0, student: 0 }, people: { pro: 0, student: 0 } };
  if (!dateIds.length) return out;
  const list = sql.join(dateIds.map((d) => sql`${d}::uuid`), sql`, `);
  const [r, h] = await Promise.all([
    db.execute<{ date_id: string; side: string; n: number }>(sql`select date_id, side, count(*)::int as n from class_holds
      where date_id in (${list}) and status in ${ACTIVE_SQL} group by date_id, side`),
    db.execute<{ id: string; held_pro: number; held_student: number }>(sql`select id, held_pro, held_student from class_dates where id in (${list})`),
  ]);
  for (const row of r.rows) if (out[row.date_id]) out[row.date_id].people[row.side === "pro" ? "pro" : "student"] = Number(row.n);
  for (const row of h.rows) if (out[row.id]) out[row.id].held = { pro: Number(row.held_pro) || 0, student: Number(row.held_student) || 0 };
  for (const k of Object.values(out)) { k.pro = k.people.pro + k.held.pro; k.student = k.people.student + k.held.student; }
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
/** Check-in + before photos time for a date (15 minutes before the start when the owner didn't set one). */
export const checkinOf = (d: Pick<ClassDate, "checkinAt" | "startsAt">) => d.checkinAt ?? new Date(d.startsAt.getTime() - 15 * 60_000);
export const scheduleLines = (d: Pick<ClassDate, "checkinAt" | "startsAt" | "endsAt">) => [`Check-in & before photos: ${fmtTime(checkinOf(d))}`, `Class: ${fmtTime(d.startsAt)} – ${fmtTime(d.endsAt)}`];

/* ── Readiness: the normal rules, unchanged ── */

/** Students: verified (not just the temporary school-email access), and parent-approved when under 18. */
export async function studentReady(userId: string) {
  const [u, p] = await Promise.all([db.query.users.findFirst({ where: eq(users.id, userId) }), db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) })]);
  // Non-student models (classes open to non-students): the 18+ account with a confirmed email is all they need.
  if (u?.accountType === "customer") return true;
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
  const active = rows.find((r) => (WITH_STANDBY as readonly string[]).includes(r.h.status) && r.d.status === "open" && r.d.endsAt.getTime() > Date.now());
  return active ?? rows.find((r) => r.d.status === "cancelled" && r.h.status === "cancelled" && r.d.startsAt.getTime() > Date.now()) ?? rows[0] ?? null;
}

/** Every active seat this person holds (any class). */
export async function myActiveHolds(userId: string) {
  return db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(and(eq(classHolds.userId, userId), inArray(classHolds.status, [...WITH_STANDBY]), eq(classDates.status, "open"), gt(classDates.endsAt, new Date()))).orderBy(asc(classDates.startsAt));
}

export type HoldResult = { ok: true; holdId: string; status: string } | { error: string; full?: "city" | "date"; city?: { id: number; name: string } };

/**
 * Hold (or, when they're already verified/approved and agreed, sign up for) one Sunday. Seats per side and the
 * professional city limit are checked inside one INSERT … WHERE so two people can't take the last seat.
 */
export async function createHold(o: { userId: string; side: Side; dateId: string; cityId?: number | null; signNow?: boolean; readyNow?: boolean }): Promise<HoldResult> {
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, o.dateId) });
  if (!d || d.status !== "open" || d.startsAt.getTime() <= Date.now()) return { error: "That Sunday isn't open anymore. Pick another Sunday." };
  const series = await db.query.classSeries.findFirst({ where: eq(classSeries.id, d.seriesId) });
  if (!series || series.status !== "published") return { error: "Registration isn't open yet." };
  // Nearest Classroom early access (2026-12-28): before public registration opens, only enrolled members on that side.
  const early = await (await import("./classroom")).earlyProblem(series, o.userId, o.side);
  if (early) return { error: early };
  const other = await myHold(o.userId, series.id);
  if (other && (WITH_STANDBY as readonly string[]).includes(other.h.status) && other.d.id !== d.id && other.d.status === "open") return { error: `You already have a spot on ${dayLabel(other.d.startsAt)}. Give that one up first if you'd like a different Sunday.` };
  if (other && other.d.id === d.id && (WITH_STANDBY as readonly string[]).includes(other.h.status)) return { ok: true, holdId: other.h.id, status: other.h.status };

  let standby = false;
  if (o.side === "student") {
    const u = await db.query.users.findFirst({ where: eq(users.id, o.userId) });
    const why = modelProblem(series, u?.accountType);
    if (why) return { error: why };
    standby = standbyFor(series, u?.accountType);
  }
  if (standby) return createStandby(o.userId, d, series);
  const invitedBy = await inviterFor(d.id, o.userId);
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
  // Spots the owner holds by hand count as taken (2026-12-27).
  const seats = o.side === "pro" ? d.proSeats - (d.heldPro ?? 0) : d.studentSeats - (d.heldStudent ?? 0);
  const now = new Date();
  const status = o.signNow ? "signed" : o.readyNow ? "ready" : "held";
  const deadline = o.readyNow && !o.signNow ? new Date(now.getTime() + READY_HOURS * 3600_000) : null;
  const r = await db.execute<{ id: string; status: string }>(sql`
    insert into class_holds (date_id, series_id, user_id, side, city_id, status, ready_at, deadline_at, signed_at, consent_at, invited_by_hold_id, created_at)
    select ${d.id}::uuid, ${series.id}::uuid, ${o.userId}::uuid, ${o.side}, ${cityId}, ${status},
      ${o.signNow || o.readyNow ? now : null}, ${deadline}, ${o.signNow ? now : null}, ${o.signNow ? now : null}, ${invitedBy}, now()
    where (select count(*) from class_holds where date_id = ${d.id}::uuid and side = ${o.side} and status in ${ACTIVE_SQL}) < ${seats}
      and ${cityRoom}
    on conflict (date_id, user_id) do update set status = excluded.status, side = excluded.side, city_id = excluded.city_id,
      ready_at = excluded.ready_at, deadline_at = excluded.deadline_at, signed_at = excluded.signed_at, consent_at = excluded.consent_at,
      released_at = null, release_reason = null, reminder_at = null, invited_by_hold_id = coalesce(excluded.invited_by_hold_id, class_holds.invited_by_hold_id), created_at = now()
      where class_holds.status not in ${ACTIVE_SQL}
    returning id, status`);
  const row = r.rows[0];
  if (!row) {
    const k = (await dateCounts([d.id]))[d.id];
    if ((o.side === "pro" ? k.people.pro : k.people.student) >= seats) return { error: `${dayLabel(d.startsAt)} is full for ${o.side === "pro" ? "professionals" : "students"}. Pick another Sunday.`, full: "date" };
    return { error: "Your city just filled up for this class. Join the waitlist and we'll email you if a spot opens.", full: "city", city: cityId ? { id: cityId, name: (await db.query.cities.findFirst({ where: eq(cities.id, cityId) }))?.name ?? "your city" } : undefined };
  }
  const title = titleFor(series, o.side);
  if (status !== "signed") await tellOwner(row.id, "registered");
  if (status === "signed") await announceSigned(row.id);
  else if (status === "held") await inbox(o.userId, { kind: "class", title: `Your ${title} spot is being held`, body: "We'll email you when you're verified. Then you'll have 24 hours to sign up.", href: classPath(series, o.side) });
  return { ok: true, holdId: row.id, status: row.status };
}

/* ── Non-student models on standby (2026-12-27, owner) ──
 * A non-student on a students-first class picks their date and is put on STANDBY (not counted against the seats).
 * Their seat is guaranteed — moved to "ready" (24 hours to sign up + waiver, like everyone) — when someone they
 * invited with their own link (/ci/<code>) is officially signed up for the SAME date: a student, or a hairstylist
 * (whose seat needs a model). Otherwise, class.standby_days (7) before class, any open model spots go to standby
 * people in the order they signed up. */

const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

async function createStandby(userId: string, d: ClassDate, series: Series): Promise<HoldResult> {
  const r = await db.execute<{ id: string; status: string }>(sql`
    insert into class_holds (date_id, series_id, user_id, side, status, invite_code, created_at)
    values (${d.id}::uuid, ${series.id}::uuid, ${userId}::uuid, 'student', 'standby', ${newCode()}, now())
    on conflict (date_id, user_id) do update set status = 'standby', side = 'student', ready_at = null, deadline_at = null, signed_at = null, consent_at = null,
      released_at = null, release_reason = null, reminder_at = null, confirmed_via = null, invite_code = coalesce(class_holds.invite_code, excluded.invite_code), created_at = now()
      where class_holds.status not in ${ACTIVE_SQL} and class_holds.status <> 'standby'
    returning id, status`);
  const row = r.rows[0];
  if (!row) return { error: "We couldn't save your spot. Try again." };
  await tellOwner(row.id, "standby");
  const title = titleFor(series, "student");
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  await inbox(userId, { kind: "class", title: `You're on standby for ${title}`, body: "Invite a student or a hairstylist for a guaranteed confirmed seat.", href: classPath(series, "student") });
  try {
    await sendEmail({ to: u?.email, subject: `You're on standby — ${title}`, eyebrow: "Nearest · Model call", heading: `You're on standby${u?.firstName ? `, ${u.firstName}` : ""}.`,
      lines: [`${title} · ${longDay(d.startsAt)}`, STANDBY_TEXT, "Your invite links are on the model call page — they let us know the student or hairstylist came from you."],
      button: { label: "Get my invite links", url: abs(classPath(series, "student")) } });
  } catch (e) { console.error("class standby email", e); }
  return { ok: true, holdId: row.id, status: row.status };
}

/** Invite links: the standby seat (same date, someone else) behind the nearest_class_with cookie. */
async function inviterFor(dateId: string, userId: string) {
  let code = "";
  try { code = (await cookies()).get(INVITE_COOKIE)?.value ?? ""; } catch { return null; }
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const h = await db.query.classHolds.findFirst({ where: and(eq(classHolds.inviteCode, code), eq(classHolds.dateId, dateId)) });
  return h && h.userId !== userId && (h.status === "standby" || (WITH_STANDBY as readonly string[]).includes(h.status)) ? h.id : null;
}

export async function holdByInviteCode(code: string) {
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const row = (await db.select({ h: classHolds, s: classSeries }).from(classHolds).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).where(eq(classHolds.inviteCode, code)).limit(1))[0];
  return row ?? null;
}

/** Who a standby/confirmed non-student brought: their invitees for that date (active seats only). */
export async function inviteesOf(holdId: string) {
  return db.select({ id: classHolds.id, side: classHolds.side, status: classHolds.status, first: users.firstName }).from(classHolds).innerJoin(users, eq(users.id, classHolds.userId))
    .where(and(eq(classHolds.invitedByHoldId, holdId), inArray(classHolds.status, [...ACTIVE]))).orderBy(asc(classHolds.createdAt));
}

/** Standby → ready (24 hours to sign up + waiver). via = student | pro (someone they invited signed up) | open. */
async function confirmStandby(holdId: string, via: "student" | "pro" | "open") {
  const deadline = new Date(Date.now() + READY_HOURS * 3600_000);
  const [upd] = await db.update(classHolds).set({ status: "ready", readyAt: new Date(), deadlineAt: deadline, confirmedVia: via })
    .where(and(eq(classHolds.id, holdId), eq(classHolds.status, "standby"))).returning();
  if (!upd) return false;
  const [d, s, u] = await Promise.all([db.query.classDates.findFirst({ where: eq(classDates.id, upd.dateId) }), db.query.classSeries.findFirst({ where: eq(classSeries.id, upd.seriesId) }), db.query.users.findFirst({ where: eq(users.id, upd.userId) })]);
  if (!d || !s) return true;
  const nm = titleFor(s, "student");
  const why = via === "open" ? "A model spot opened for you." : via === "pro" ? "The hairstylist you invited is registered for the class." : "The student you invited is registered for the class.";
  await inbox(upd.userId, { kind: "class", title: via === "open" ? `A model spot opened: ${nm}` : `Your seat is confirmed: ${nm}`, body: `${why} Sign up and sign your waiver within 24 hours.`, href: classPath(s, "student") });
  try {
    await sendEmail({ to: u?.email, subject: via === "open" ? `A model spot opened — ${nm}` : `Your seat is confirmed — ${nm}`, eyebrow: "Nearest · Model call", heading: via === "open" ? "A model spot opened for you." : "Your seat is confirmed.",
      lines: [why, `${nm} · ${longDay(d.startsAt)}`, `Sign up and sign your waiver within 24 hours (by ${fmtDate(deadline, { weekday: "short", month: "short", day: "numeric" })} at ${fmtTime(deadline)}), or the spot goes to someone else.`],
      button: { label: "Sign up now", url: abs(classPath(s, "student")) } });
  } catch (e) { console.error("class standby confirm email", e); }
  return true;
}

/** Cron: class.standby_days before class, open model spots go to standby people (oldest first). */
async function openSpotsToStandby() {
  const { getNumber } = await import("./settings");
  const days = Math.max(0, (await getNumber("class.standby_days").catch(() => 7)) || 7);
  const soon = await db.select().from(classDates).where(and(eq(classDates.status, "open"), gt(classDates.startsAt, new Date()), sql`${classDates.startsAt} <= now() + make_interval(days => ${days})`));
  let n = 0;
  for (const d of soon) {
    const left = d.studentSeats - ((await dateCounts([d.id]))[d.id]?.student ?? 0);
    if (left <= 0) continue;
    const wait = await db.select({ id: classHolds.id }).from(classHolds).where(and(eq(classHolds.dateId, d.id), eq(classHolds.status, "standby"))).orderBy(asc(classHolds.createdAt)).limit(left);
    for (const w of wait) if (await confirmStandby(w.id, "open")) n++;
  }
  return n;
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
    const link = abs(classPath(r.s, r.h.side));
    const nm = titleFor(r.s, r.h.side);
    await inbox(r.h.userId, { kind: "class", title: `You can now sign up for ${nm}`, body: `You're ${word}. Your spot is held for 24 hours.`, href: classPath(r.s, r.h.side) });
    try {
      await sendEmail({ to: u?.email, subject: `You can now sign up for ${nm}`, eyebrow: "Nearest · Free class", heading: `You're ${word}${u?.firstName ? `, ${u.firstName}` : ""}!`,
        lines: [`Your spot in ${nm} on ${longDay(r.d.startsAt)} is being held for you.`, `You have 24 hours (until ${fmtDate(deadline, { weekday: "short", month: "short", day: "numeric" })} at ${fmtTime(deadline)}) to sign up. If you don't, your spot is released.`, "Can't go? Just ignore this email and your spot goes to someone else."],
        button: { label: "Sign up for the class", url: link } });
    } catch (e) { console.error("class ready email", e); }
  }
  return n;
}

export type WaiverInput = {
  serviceConsent: boolean; participationAck: boolean; hasAllergies: boolean | null; allergies: string;
  photoOk: boolean | null; videoOk: boolean | null; promoOk: boolean | null; signature: string; ip?: string | null; userAgent?: string | null;
};

/** What's missing from a waiver (null = complete). */
export function waiverProblem(w: WaiverInput, guardian?: { name: string; relationship: string; phone: string; email: string }) {
  if (guardian) {
    if (!guardian.name.trim()) return "Enter your full name (parent or legal guardian).";
    if (!guardian.relationship.trim()) return "Tell us your relationship to the student.";
    if (!/^\S+@\S+\.\S+$/.test(guardian.email.trim())) return "Enter your email address.";
    if (guardian.phone.replace(/\D/g, "").length < 10) return "Enter your phone number.";
  }
  if (!w.serviceConsent) return "Tick the consent to hair styling services.";
  if (!w.participationAck) return "Tick the hands-on class acknowledgment.";
  if (w.hasAllergies === null) return "Answer the allergies and scalp sensitivities question.";
  if (w.hasAllergies && !w.allergies.trim()) return "Tell us the allergies or sensitivities.";
  if (w.photoOk !== true || w.videoOk !== true || w.promoOk !== true) return "Agreeing to photos, video and promotional use is required to sign up for this class — it helps professionals build their portfolios.";
  if (w.signature.trim().length < 3) return "Type your full name to sign.";
  return null;
}

/** The official sign-up (after the 24-hour email). Students sign the waiver here (18+) or a parent/guardian is emailed
 *  it (under 18 — the seat stays "waiver" until they sign). Returns a bag checkout URL when a pro added the bag. */
export async function signUp(o: { holdId: string; userId: string; consent: boolean; bag: boolean; waiver?: WaiverInput }): Promise<{ ok: true; checkout?: string; guardian?: boolean } | { error: string }> {
  if (!o.consent) return { error: "Tick the box to agree to the class rules." };
  await promoteHolds(o.userId);
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(and(eq(classHolds.id, o.holdId), eq(classHolds.userId, o.userId))).limit(1))[0];
  if (!row) return { error: "We couldn't find your spot." };
  if (row.h.status === "held") return { error: "Your spot is held until you're verified. We'll email you as soon as you are." };
  if (row.h.status === "waiver") return { ok: true, guardian: true };
  if (row.h.status !== "ready" && row.h.status !== "signed") return { error: "Your spot was released. Register again if a seat is open." };
  if (row.h.status === "ready") {
    const needsWaiver = row.h.side === "student" && row.s.waiverOn;
    const u = await db.query.users.findFirst({ where: eq(users.id, o.userId) });
    const { needsGuardian } = await import("./guardian");
    // Nearest Classroom (2026-12-28): an active model enrollment on the current Terms already holds the signed
    // agreement (and the parent/guardian's signature for under 18) — no second waiver at each class.
    const room = needsWaiver ? await (await import("./classroom")).classroomWaiver(o.userId) : null;
    const minor = needsWaiver && u && !room ? needsGuardian(u) : false;
    if (needsWaiver && !minor && !room) {
      if (!o.waiver) return { error: "Fill in the waiver to sign up." };
      const p = waiverProblem(o.waiver);
      if (p) return { error: p };
    }
    const next = needsWaiver && minor ? "waiver" : "signed";
    const [upd] = await db.update(classHolds).set({ status: next, signedAt: next === "signed" ? new Date() : null, consentAt: new Date() })
      .where(and(eq(classHolds.id, row.h.id), eq(classHolds.status, "ready"), gt(classHolds.deadlineAt, new Date()))).returning();
    if (!upd) return { error: "Your 24 hours ran out and your spot was released. Register again if a seat is open." };
    if (room) {
      const none = !room.allergies || /^(none|no|n\/a|na)\.?$/i.test(room.allergies.trim());
      const g = Boolean(room.guardianSignedAt);
      await saveWaiver(row.h.id, o.userId, g ? "guardian" : "self",
        { serviceConsent: true, participationAck: true, hasAllergies: !none, allergies: none ? "" : room.allergies ?? "", photoOk: true, videoOk: true, promoOk: true, signature: (g ? room.guardianPrinted : room.printedName) ?? "", ip: g ? room.guardianIp : room.ip, userAgent: room.userAgent },
        g ? { name: room.guardianName ?? room.guardianPrinted ?? "", relationship: room.guardianRelationship ?? "Parent", phone: room.guardianPhone ?? "", email: room.guardianSignerEmail ?? "" }
          : { name: room.printedName ?? "", relationship: "Self", phone: u?.phone ?? "", email: u?.email ?? "" });
    } else if (needsWaiver && !minor && o.waiver) await saveWaiver(row.h.id, o.userId, "self", o.waiver, { name: o.waiver.signature, relationship: "Self", phone: u?.phone ?? "", email: u?.email ?? "" });
    if (next === "signed") await announceSigned(row.h.id);
    else {
      await sendGuardianWaiver(row.h.id);
      await inbox(o.userId, { kind: "class", title: "Waiting for your parent or guardian", body: "We emailed them the class waiver. You're officially signed up once they sign it.", href: classPath(row.s, "student") });
      return { ok: true, guardian: true };
    }
  }
  if (o.bag && row.h.side === "pro") {
    const url = await bagCheckout(row.h.id, o.userId);
    if ("error" in url) return { ok: true };
    return { ok: true, checkout: url.url };
  }
  return { ok: true };
}

/* ── Waivers ── */

async function saveWaiver(holdId: string, userId: string, signer: "self" | "guardian", w: WaiverInput, who: { name: string; relationship: string; phone: string; email: string }) {
  const { WAIVER_VERSION } = await import("./class-waiver");
  const v = {
    signer, signerName: who.name.trim().slice(0, 120), relationship: who.relationship.trim().slice(0, 60), signerPhone: who.phone.trim().slice(0, 30), signerEmail: who.email.trim().slice(0, 160),
    serviceConsent: w.serviceConsent, participationAck: w.participationAck, hasAllergies: w.hasAllergies, allergies: w.hasAllergies ? w.allergies.trim().slice(0, 1000) : null,
    photoOk: w.photoOk, videoOk: w.videoOk, promoOk: w.promoOk, signature: w.signature.trim().slice(0, 120), signedAt: new Date(), ip: w.ip ?? null, userAgent: (w.userAgent ?? "").slice(0, 300) || null, version: WAIVER_VERSION,
  };
  await db.insert(classWaivers).values({ holdId, userId, ...v }).onConflictDoUpdate({ target: classWaivers.holdId, set: v });
}

/** Email the student's parent/guardian the waiver link (the address from the student's parent approval). */
export async function sendGuardianWaiver(holdId: string) {
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).where(eq(classHolds.id, holdId)).limit(1))[0];
  if (!row || row.h.status !== "waiver") return { error: "This seat isn't waiting for a waiver." };
  const [u, p] = await Promise.all([db.query.users.findFirst({ where: eq(users.id, row.h.userId) }), db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, row.h.userId) })]);
  const to = p?.guardianEmail;
  if (!to) return { error: "We don't have a parent or guardian email for this student." };
  const { randomBytes, createHash } = await import("node:crypto");
  const token = randomBytes(24).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.insert(classWaivers).values({ holdId, userId: row.h.userId, signer: "guardian", tokenHash, sentTo: to, sentAt: new Date() })
    .onConflictDoUpdate({ target: classWaivers.holdId, set: { signer: "guardian", tokenHash, sentTo: to, sentAt: new Date() }, setWhere: sql`${classWaivers.signedAt} is null` });
  try {
    await sendEmail({ to, subject: `Please sign ${u?.firstName ?? "your student"}'s model call waiver — ${titleFor(row.s, "student")}`, eyebrow: "Nearest · Free class", heading: `${u?.firstName ?? "Your student"} signed up for ${titleFor(row.s, "student")}`,
      lines: [`${longDay(row.d.startsAt)}. ${scheduleLines(row.d).join(" · ")}.`, "Because they're under 18, a parent or legal guardian needs to sign the class waiver before they can attend. It takes about two minutes and no account is needed.", "Their seat stays pending until it's signed."],
      button: { label: "Read and sign the waiver", url: abs(`/class/waiver/${token}`) } });
  } catch (e) { console.error("guardian waiver email", e); }
  return { ok: true as const, to };
}

export async function guardianWaiverByToken(token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const { createHash } = await import("node:crypto");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const w = await db.query.classWaivers.findFirst({ where: eq(classWaivers.tokenHash, tokenHash) });
  if (!w) return null;
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries, first: users.firstName, last: users.lastName }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).innerJoin(users, eq(users.id, classHolds.userId)).where(eq(classHolds.id, w.holdId)).limit(1))[0];
  return row ? { w, ...row } : null;
}

/** The parent/guardian signs → the seat is officially signed up. */
export async function signGuardianWaiver(token: string, w: WaiverInput, who: { name: string; relationship: string; phone: string; email: string }) {
  const found = await guardianWaiverByToken(token);
  if (!found) return { error: "This waiver link isn't valid. Ask the student to resend it from the class page." };
  if (found.w.signedAt) return { ok: true as const, already: true };
  if (found.h.status !== "waiver") return { error: "This seat is no longer waiting for a waiver." };
  const p = waiverProblem(w, who);
  if (p) return { error: p };
  await saveWaiver(found.h.id, found.h.userId, "guardian", w, who);
  const [upd] = await db.update(classHolds).set({ status: "signed", signedAt: new Date() }).where(and(eq(classHolds.id, found.h.id), eq(classHolds.status, "waiver"))).returning();
  if (upd) await announceSigned(found.h.id);
  return { ok: true as const };
}

export async function waiverFor(holdId: string) {
  return (await db.query.classWaivers.findFirst({ where: eq(classWaivers.holdId, holdId) })) ?? null;
}

/** Owner check-in at class. Models need a signed waiver; nobody checks in unless officially signed up. */
export async function checkIn(holdId: string) {
  const row = (await db.select({ h: classHolds, s: classSeries }).from(classHolds).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).where(eq(classHolds.id, holdId)).limit(1))[0];
  if (!row) return { error: "Not found." };
  if (row.h.status !== "signed") return { error: row.h.status === "waiver" ? "Waiver needed — the parent or guardian hasn't signed yet." : "They aren't signed up." };
  if (row.h.side === "student" && row.s.waiverOn && !(await waiverFor(holdId))?.signedAt) return { error: "Waiver needed before check-in." };
  await db.update(classHolds).set({ checkedInAt: new Date() }).where(eq(classHolds.id, holdId));
  return { ok: true as const };
}

/** Email + bell after someone is officially signed up. */
async function announceSigned(holdId: string) {
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries, city: cities.name }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classHolds.id, holdId)).limit(1))[0];
  if (!row) return;
  await tellOwner(holdId, "signed");
  if (row.h.invitedByHoldId) await confirmStandby(row.h.invitedByHoldId, row.h.side === "pro" ? "pro" : "student").catch((e) => console.error("standby confirm", e));
  const u = await db.query.users.findFirst({ where: eq(users.id, row.h.userId) });
  const nm = titleFor(row.s, row.h.side);
  await inbox(row.h.userId, { kind: "class", title: `You're signed up for ${nm}`, body: `${dayLabel(row.d.startsAt)} · check-in ${fmtTime(checkinOf(row.d))} · tap for the address`, href: classPath(row.s, row.h.side) });
  try {
    await sendEmail({ to: u?.email, subject: `You're signed up — ${nm}, ${dayLabel(row.d.startsAt)}`, eyebrow: "Nearest · Free class", heading: row.h.side === "student" ? "You have officially been signed up for the model call." : "You have officially been signed up for the class.",
      lines: [`When: ${longDay(row.d.startsAt)}`, ...scheduleLines(row.d), `Where: ${row.d.place || row.city || "We'll email the address before class"}`, row.s.sponsored ? "Everything is provided — you don't need to buy any products or equipment." : "", "Can't make it? Give up your spot from the class page so someone else can come."].filter(Boolean),
      button: { label: "See my class", url: abs(classPath(row.s, row.h.side)) } });
  } catch (e) { console.error("class signed email", e); }
}

/** Give up a seat (held, ready or signed). A paid bag stays theirs to pick up at a class. */
export async function giveUp(holdId: string, userId: string) {
  const [row] = await db.update(classHolds).set({ status: "given_up", releasedAt: new Date(), releaseReason: "Gave up the spot" })
    .where(and(eq(classHolds.id, holdId), eq(classHolds.userId, userId), inArray(classHolds.status, [...WITH_STANDBY]))).returning();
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
    success_url: `${abs(classPath(row.s))}?bag=done&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: abs(`${classPath(row.s)}?bag=cancelled`),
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
  await inbox(row.userId, { kind: "class", title: "Your class bag is paid", body: "Pick it up at check-in.", href: series ? classPath(series) : `/class/${SERIES_SLUG}` });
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
    .where(and(eq(classHolds.dateId, dateId), inArray(classHolds.status, [...WITH_STANDBY]))).returning();
  for (const h of held) {
    const u = await db.query.users.findFirst({ where: eq(users.id, h.userId) });
    await inbox(h.userId, { kind: "class", title: `${dayLabel(d.startsAt)} was cancelled`, body: "Pick another Sunday — your account stays ready.", href: series ? classPath(series, h.side) : `/class/${SERIES_SLUG}` });
    try {
      await sendEmail({ to: u?.email, subject: `Cancelled: ${series ? titleFor(series, h.side) : "class"} on ${dayLabel(d.startsAt)}`, eyebrow: "Nearest · Free class", heading: "This Sunday was cancelled",
        lines: [`We're sorry — ${longDay(d.startsAt)} is cancelled.${reason ? ` ${reason}` : ""}`, "You can register for another Sunday.", ...(h.bagStatus === "paid" ? ["Your class bag is still yours — pick it up at the Sunday you choose, or reply and we'll refund it."] : [])],
        button: { label: "Register for another Sunday", url: abs(series ? classPath(series, h.side) : `/class/${SERIES_SLUG}`) } });
    } catch (e) { console.error("class cancel email", e); }
  }
  return held.length;
}

/* ── Cron (every 15 minutes) ── */

export async function runClassSeries() {
  const promoted = await promoteHolds();
  const standbyOpened = await openSpotsToStandby().catch((e) => { console.error("standby open spots", e); return 0; });
  // 24 hours ran out → released (they can register again if a seat is open).
  const expired = await db.update(classHolds).set({ status: "released", releasedAt: new Date(), releaseReason: "24 hours passed" })
    .where(and(eq(classHolds.status, "ready"), sql`${classHolds.deadlineAt} < now()`)).returning();
  for (const h of expired) {
    const [d, s, u] = await Promise.all([db.query.classDates.findFirst({ where: eq(classDates.id, h.dateId) }), db.query.classSeries.findFirst({ where: eq(classSeries.id, h.seriesId) }), db.query.users.findFirst({ where: eq(users.id, h.userId) })]);
    await inbox(h.userId, { kind: "class", title: `Your ${s ? titleFor(s, h.side) : "class"} spot was released`, body: "You didn't sign up within 24 hours. You can register again if a spot is open.", href: s ? classPath(s, h.side) : `/class/${SERIES_SLUG}` });
    try {
      await sendEmail({ to: u?.email, subject: `Your ${s ? titleFor(s, h.side) : "class"} spot was released`, eyebrow: "Nearest · Free class", heading: "Your spot was released.",
        lines: [`You didn't sign up within 24 hours, so your spot for ${d ? longDay(d.startsAt) : "that Sunday"} went back to the class.`, "You can still register again if a spot is open."], button: { label: "Register again", url: abs(s ? classPath(s, h.side) : `/class/${SERIES_SLUG}`) } });
    } catch (e) { console.error("class released email", e); }
  }
  // Holds still waiting when the class starts are released quietly; finished Sundays are done.
  await db.execute(sql`update class_holds h set status = 'released', released_at = now(), release_reason = 'Class started'
    from class_dates d where d.id = h.date_id and h.status in ('held', 'ready', 'waiver', 'standby') and d.starts_at < now()`);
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
      await sendEmail({ to: u?.email, subject: `Tomorrow: ${titleFor(r.s, r.h.side)} — check-in ${fmtTime(checkinOf(r.d))}`, eyebrow: "Nearest · Free class", heading: `See you tomorrow${u?.firstName ? `, ${u.firstName}` : ""}.`,
        lines: [longDay(r.d.startsAt), ...scheduleLines(r.d), r.d.place || r.city || "", "Can't make it anymore? Give up your spot so someone else can come."].filter(Boolean),
        button: { label: "See my class", url: abs(classPath(r.s, r.h.side)) } });
    } catch (e) { console.error("class reminder", e); }
  }
  // Parent/guardian hasn't signed and class is within ~30 hours: send the waiver link again (once).
  const pending = await db.select({ h: classHolds }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .where(and(eq(classHolds.status, "waiver"), sql`${classHolds.reminderAt} is null`, eq(classDates.status, "open"), sql`${classDates.startsAt} between now() and now() + interval '30 hours'`));
  for (const r of pending) {
    const [upd] = await db.update(classHolds).set({ reminderAt: new Date() }).where(and(eq(classHolds.id, r.h.id), sql`${classHolds.reminderAt} is null`)).returning();
    if (upd) await sendGuardianWaiver(r.h.id).catch(() => null);
  }
  return { promoted, standbyOpened, released: expired.length, reminded: soon.length, waiverNudges: pending.length };
}

/* ── Registration cookie (signed-out visitors: remembered through sign-up) ── */

export type ClassCookie = { d: string; s: Side; c?: number | null; w?: boolean; slug?: string };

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
  const c = await readClassCookie();
  if (!c) return null;
  if (c.w) return `/class/${c.slug ?? SERIES_SLUG}/hold`;
  const d = await db.query.classDates.findFirst({ where: eq(classDates.id, c.d) });
  const s = d ? await db.query.classSeries.findFirst({ where: eq(classSeries.id, d.seriesId) }) : null;
  return `/class/${s?.slug ?? c.slug ?? SERIES_SLUG}/hold`;
}

/** Google Calendar link for a signed-up Sunday. */
export function calendarLink(title: string, d: ClassDate, where: string) {
  const f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(checkinOf(d))}/${f(d.endsAt)}&location=${encodeURIComponent(where)}&details=${encodeURIComponent("Nearest free class. Everything is provided.")}`;
}

/** Owner: roster for one Sunday. */
export async function roster(dateId: string) {
  return db.select({ h: classHolds, w: classWaivers, first: users.firstName, last: users.lastName, email: users.email, city: cities.name }).from(classHolds)
    .innerJoin(users, eq(users.id, classHolds.userId)).leftJoin(cities, eq(cities.id, classHolds.cityId)).leftJoin(classWaivers, eq(classWaivers.holdId, classHolds.id))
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


/* ── The owner hears about every sign-up (2026-12-27, owner: "how will I know the sign up for the class") ──
 * A bell + an email to the main owner when someone registers for a date (seat held / ready / on standby) and when
 * they are officially signed up. Never blocks the person's sign-up. */
const OWNER_EVENT = { registered: "registered", standby: "is on standby", signed: "is officially signed up" } as const;
export async function tellOwner(holdId: string, event: keyof typeof OWNER_EVENT) {
  try {
    const row = (await db.select({ h: classHolds, d: classDates, s: classSeries, u: users }).from(classHolds)
      .innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
      .innerJoin(users, eq(users.id, classHolds.userId)).where(eq(classHolds.id, holdId)).limit(1))[0];
    if (!row) return;
    const { h, d, s: series, u } = row;
    const { mainOwnerId } = await import("./partner");
    const owner = await mainOwnerId();
    if (!owner) return;
    const who = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || "Someone";
    const kind = h.side === "pro" ? "Professional" : u.accountType === "customer" ? "Non-student model" : "Student model";
    const k = (await dateCounts([d.id]))[d.id] ?? { pro: 0, student: 0 };
    const name = titleFor(series, h.side);
    const statusLine = h.status === "held" ? "Seat held — waiting for them to finish verifying." : h.status === "ready" ? "Ready — they have 24 hours to sign up." : h.status === "standby" ? "On standby (students first)." : h.status === "waiver" ? "Waiting for a parent or guardian to sign the waiver." : h.status === "signed" ? "Signed up for the class." : "";
    const seats = `Professionals ${k.pro} of ${d.proSeats} · Models ${k.student} of ${d.studentSeats}`;
    const { notifyAdmins } = await import("./outreach");
    await notifyAdmins({ kind: "free_class_signup", title: `${who} ${OWNER_EVENT[event]} — ${name}`, body: `${kind} · ${dayLabel(d.startsAt)}. ${statusLine} ${seats}`, href: `/admin/free-classes/person/${h.id}` }, [owner]);
    const o = await db.query.users.findFirst({ where: eq(users.id, owner) });
    await sendEmail({ to: o?.email, subject: `Free class: ${who} ${OWNER_EVENT[event]}`, eyebrow: "Nearest · Free classes", heading: `${who} ${OWNER_EVENT[event]}.`,
      lines: [`${name} · ${longDay(d.startsAt)}`, `${kind}. ${statusLine}`, seats],
      button: { label: "See their profile and waiver", url: abs(`/admin/free-classes/person/${h.id}`) } });
  } catch (e) { console.error("free class owner notice", e); }
}

/** Every sign-up across the free classes, newest first (admin list). */
export async function recentSignups(limit = 40) {
  return db.select({ id: classHolds.id, side: classHolds.side, status: classHolds.status, at: classHolds.createdAt,
    first: users.firstName, last: users.lastName, accountType: users.accountType, seriesId: classSeries.id, title: classSeries.title, studentTitle: classSeries.studentTitle, startsAt: classDates.startsAt })
    .from(classHolds).innerJoin(users, eq(users.id, classHolds.userId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId)).innerJoin(classDates, eq(classDates.id, classHolds.dateId))
    .orderBy(desc(classHolds.createdAt)).limit(limit);
}
