import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, users, studentProfiles, professionalProfiles, schools, cities, categories, platformSettings, classroomEnrollments, classSeries, classHolds, classDates } from "@/db";
import { inbox } from "./inbox";
import { sendEmail } from "./email";
import { SITE_URL } from "./public/site";
import { TZ } from "./time";

/*
 * Nearest Classroom (2026-12-28, owner spec "Nearest Classroom — Registration System Update").
 * Two permanent enrollments — professionals (free hands-on training) and models — signed ONCE with the Classroom
 * Terms. Picking a class date still happens on each class (the existing free class system, unchanged). Enrolled
 * active account holders get early access to each workshop before it opens to everyone.
 */

export type Kind = "pro" | "model";
export const KINDS: Kind[] = ["pro", "model"];
export const isKind = (k: unknown): k is Kind => k === "pro" || k === "model";
export const CLASSROOM_COOKIE = "nearest_classroom";
export const SHIRT_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"] as const;
export const EARLY_DAYS = 7;

export const PRO_CARD = {
  title: "Register for FREE Hands-On Training",
  body: "Join Nearest Classroom to receive access to upcoming hands-on training workshops, develop your skills, work with live models and build your professional portfolio.",
  provided: "Hair, products and tools are provided for designated workshops.",
  fees: "No enrollment or signup fees.",
  button: "Register for Free Training",
};
export const MODEL_CARD = {
  title: "Become a Nearest Model",
  body: "Register to receive opportunities for complimentary hairstyles through our upcoming hands-on training workshops and model calls.",
  points: ["Complimentary hairstyles", "No hidden costs", "No signup fees", "Hair included for designated model calls", "Open to students and nonstudents", "Verified students receive priority"],
  button: "Become a Model",
};
export const CONFIRM = {
  pro: "You're officially enrolled in Nearest Classroom! You'll receive notifications when free hands-on training opportunities become available in your area.",
  model: "You're officially enrolled as a Nearest Model! You'll receive notifications when complimentary hairstyling opportunities become available in your area.",
};
export const EARLY_LINE = { pro: `Because you have an active Nearest account, you see every new workshop ${EARLY_DAYS} days before it opens to the public, so you can claim a seat first.`, model: `Because you have an active Nearest account, you see every new workshop and model call ${EARLY_DAYS} days before it opens to the public. Verified students also get priority for model spots.` };
export const ACKS = [
  "I have read and agree to the Nearest Terms and Conditions.",
  "I understand that participation is voluntary and acknowledge the inherent risks associated with beauty workshops and model calls.",
];
export const MEDIA_TEXT = {
  pro: "I agree to photos and video of me and my work at workshops being used by Nearest for promotion.",
  model: "I agree to photos and video of my service being used by Nearest and the professional for portfolios and promotion.",
};
export const MEDIA_NOTE = { pro: "Workshops are photographed and filmed. This is a separate agreement from the one above, and it's required to take part.", model: "Workshops are photographed and filmed to build the professionals' portfolios. This is a separate agreement from the one above, and it's required to take part." };
export const RISK_TITLE = "Voluntary Participation, Assumption of Risk and Release of Liability";

export type Terms = { version: string; sections: { title: string; body: string }[] };
export const DEFAULT_TERMS: Terms = {
  version: "2026-12-28",
  sections: [
    { title: "Who these terms are for", body: "These terms cover Nearest Classroom: free hands-on training workshops for professionals and complimentary model calls for models, run by Nearest, LLC. They add to the Nearest Terms you accepted when you created your Nearest account." },
    { title: "Enrollment", body: "Enrollment is free. There are no enrollment fees, signup fees or hidden charges. Enrolling lets us notify you when workshops and model calls open in your area. Verified students receive priority for model opportunities." },
    { title: RISK_TITLE, body: "Participation in Nearest Classroom workshops, hands-on training sessions and model calls is voluntary. Participants acknowledge that beauty-related activities may involve inherent risks, including but not limited to allergic reactions, skin or scalp irritation, hair damage, discomfort, burns, accidental injury and dissatisfaction with styling results.\n\nParticipants agree to disclose known allergies, sensitivities and relevant conditions before participating and to follow all applicable safety instructions.\n\nBy voluntarily participating, participants acknowledge and accept the inherent risks associated with these activities.\n\nTo the extent permitted by applicable law, participants agree to release Nearest and its representatives from claims arising from the inherent risks of voluntary participation.\n\nNothing in this agreement waives rights or liabilities that cannot lawfully be waived." },
    { title: "Participants under 18", body: "If you are under 18, a parent or legal guardian must read these terms and sign for you before your enrollment is complete. Your enrollment stays pending until they do." },
    { title: "Workshops, dates and early access", body: "When a workshop is published, enrolled participants with an active Nearest account get early access to register before it opens to the public. You choose your date on the workshop page. Seats are limited and each workshop's own details, schedule and rules apply." },
    { title: "Photos and video", body: "Workshops are photographed and filmed. Your consent to photos and video is a separate agreement you give at enrollment." },
    { title: "Changes to these terms", body: "If these terms change, we will ask you to read and sign the new version before you register for your next workshop. Your signed agreements stay available in your account." },
  ],
};

const TERMS_KEY = "classroom.terms";
/* ── Show / hide the two sign-up cards on the site (2026-12-29, owner) ── */
const SHOW_KEY = { pro: "classroom.show_pro", model: "classroom.show_model" } as const;
/** Whether "Register for FREE Hands-On Training" (pro) and "Become a Nearest Model" (model) show on the site. Default: shown. */
export async function cardsShown(): Promise<Record<Kind, boolean>> {
  const rows = await db.query.platformSettings.findMany({ where: inArray(platformSettings.key, [SHOW_KEY.pro, SHOW_KEY.model]) });
  const get = (k: string) => { const r = rows.find((x) => x.key === k); return r ? r.value !== false : true; };
  return { pro: get(SHOW_KEY.pro), model: get(SHOW_KEY.model) };
}
export async function setCardShown(kind: Kind, on: boolean, userId: string) {
  await db.insert(platformSettings).values({ key: SHOW_KEY[kind], value: on, updatedBy: userId }).onConflictDoUpdate({ target: platformSettings.key, set: { value: on, updatedBy: userId, updatedAt: new Date() } });
}

export async function getTerms(): Promise<Terms> {
  const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, TERMS_KEY) });
  const v = r?.value as Terms | undefined;
  return v && typeof v.version === "string" && Array.isArray(v.sections) && v.sections.length ? v : DEFAULT_TERMS;
}
/** Saving the Terms always makes a new version; everyone enrolled re-signs before their next registration. */
export async function saveTerms(sections: Terms["sections"], userId: string) {
  const cur = await getTerms();
  const day = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const version = cur.version === day || cur.version.startsWith(`${day}-`) ? `${day}-${Number(cur.version.split("-")[3] ?? "1") + 1}` : day;
  const v: Terms = { version, sections };
  await db.insert(platformSettings).values({ key: TERMS_KEY, value: v, updatedBy: userId }).onConflictDoUpdate({ target: platformSettings.key, set: { value: v, updatedBy: userId, updatedAt: new Date() } });
  return { before: cur.version, after: version };
}

export async function enrollmentFor(userId: string, kind: Kind) {
  return (await db.query.classroomEnrollments.findFirst({ where: and(eq(classroomEnrollments.userId, userId), eq(classroomEnrollments.kind, kind)) })) ?? null;
}
export const sideKind = (side: "pro" | "student"): Kind => (side === "pro" ? "pro" : "model");

/** Which enrollment an account type can make: professionals → pro; students and 18+ accounts → model. */
export function kindAllowed(accountType: string | null | undefined, kind: Kind) {
  if (kind === "pro") return accountType === "professional";
  return accountType === "student" || accountType === "customer";
}

export async function isMinor(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.accountType !== "student") return false;
  const { needsGuardian } = await import("./guardian");
  return needsGuardian(u);
}

/** What we already know about them — shown on the details step so nothing is typed twice. */
export async function prefillFor(userId: string, kind: Kind) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const out = { name: [u?.firstName, u?.lastName].filter(Boolean).join(" "), email: u?.email ?? "", phone: u?.phone ?? "", accountType: u?.accountType ?? "", zip: "", city: "", school: "", student: "" as "" | "verified" | "pending" | "not", business: "", category: "", categoryId: null as number | null };
  if (u?.accountType === "student") {
    const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) });
    out.student = p?.verificationStatus === "verified" ? "verified" : "pending";
    if (p?.schoolId) {
      const s = (await db.select({ name: schools.name, city: cities.name, state: cities.state }).from(schools).leftJoin(cities, eq(cities.id, schools.cityId)).where(eq(schools.id, p.schoolId)).limit(1))[0];
      if (s) { out.school = s.name; out.city = s.city ? `${s.city}, ${s.state}` : ""; }
    }
  } else if (u?.accountType === "customer") out.student = "not";
  if (kind === "pro") {
    const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
    out.business = p?.businessName ?? "";
    out.zip = p?.zip ?? "";
    const cityId = p?.slotCityId ?? p?.cityId ?? null;
    if (cityId) { const c = await db.query.cities.findFirst({ where: eq(cities.id, cityId) }); if (c) out.city = `${c.name}, ${c.state}`; }
    out.categoryId = p?.slotCategoryId ?? null;
    if (out.categoryId) out.category = (await db.query.categories.findFirst({ where: eq(categories.id, out.categoryId) }))?.name ?? "";
  }
  const e = await enrollmentFor(userId, kind);
  if (e?.zip) out.zip = e.zip;
  return { ...out, prefs: e?.prefs ?? {}, allergies: e?.allergies ?? "" };
}

/* ── Choices on the details step ── */
export const STYLE_CHOICES = ["Ponytails", "Braids", "Silk press", "Sew-ins & wigs", "Locs", "Cuts & color", "Natural styles", "Updos"];
export const LENGTH_CHOICES = ["Short", "Shoulder", "Long"];
export const EXPERIENCE_CHOICES = ["Just starting", "1–3 years", "3+ years"];
export const DAY_CHOICES = ["Weekday evenings", "Saturdays", "Sundays"];
export const TRAVEL_CHOICES = ["Up to 10 miles", "Up to 15 miles", "Up to 25 miles", "Up to 40 miles"];

export type EnrollInput = {
  kind: Kind; zip: string; styles: string[]; length: string; experience: string; days: string[]; travel: string; shirt: string; allergies: string;
  ackTerms: boolean; ackRisk: boolean; ackNoGuarantee: boolean; mediaOk: boolean; printedName: string; signature: string; termsVersion: string; ip?: string | null; userAgent?: string | null;
};

export function enrollProblem(i: EnrollInput, current: string) {
  if (!/^\d{5}$/.test(i.zip)) return "Enter your 5-digit ZIP code.";
  if (!i.styles.length) return i.kind === "pro" ? "Pick at least one thing you'd like to learn." : "Pick at least one style you'd like to model for.";
  if (i.kind === "model" && !LENGTH_CHOICES.includes(i.length)) return "Pick your hair length.";
  if (i.kind === "pro" && !EXPERIENCE_CHOICES.includes(i.experience)) return "Pick your experience.";
  if (!i.days.length) return "Pick when you can usually come.";
  if (!TRAVEL_CHOICES.includes(i.travel)) return "Pick how far you'll travel.";
  if (!(SHIRT_SIZES as readonly string[]).includes(i.shirt)) return "Pick your t-shirt size.";
  if (i.kind === "model" && !i.allergies.trim()) return "Answer the allergies question (write \"None\" if you have none).";
  if (i.termsVersion !== current) return "The Terms were just updated. Read them again before you sign.";
  if (!i.ackTerms || !i.ackRisk) return "Tick both boxes to agree.";
  if (!i.mediaOk) return "The photo and video consent is required to take part in workshops.";
  if (i.printedName.trim().split(/\s+/).length < 2) return "Type your full legal name (first and last).";
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,}$/.test(i.signature) || i.signature.length > 200_000) return "Sign in the signature box.";
  return null;
}

/** Save the enrollment (new, or a re-sign of the updated Terms). Under 18 → pending until a parent/guardian signs. */
export async function enroll(userId: string, i: EnrollInput) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || !kindAllowed(u.accountType, i.kind)) return { error: i.kind === "pro" ? "Professional training is for professional accounts. Sign in with your professional account." : "Becoming a model needs a student account or an 18+ Nearest account." };
  const terms = await getTerms();
  const p = enrollProblem(i, terms.version);
  if (p) return { error: p };
  const { cityFromZip } = await import("./class-series");
  const c = await cityFromZip(i.zip);
  const pre = await prefillFor(userId, i.kind);
  const minor = i.kind === "model" && (await isMinor(userId));
  const prev = await enrollmentFor(userId, i.kind);
  const guardianOk = Boolean(prev?.guardianSignedAt && prev.termsVersion === terms.version);
  const status = minor && !guardianOk ? "pending_guardian" : "active";
  const prefs = { styles: i.styles.slice(0, 12), length: i.kind === "model" ? i.length : "", experience: i.kind === "pro" ? i.experience : "", days: i.days.slice(0, 5), travel: i.travel, shirt: i.shirt };
  const now = new Date();
  // Re-signing keeps the earlier signed agreement in history (never overwritten away).
  const history = prev?.signedAt ? [...(prev.history ?? []), { termsVersion: prev.termsVersion, printedName: prev.printedName, signature: prev.signature, signedAt: prev.signedAt, ip: prev.ip, guardianPrinted: prev.guardianPrinted, guardianSignature: prev.guardianSignature, guardianSignedAt: prev.guardianSignedAt, guardianName: prev.guardianName, guardianRelationship: prev.guardianRelationship }].slice(-10) : [];
  const v = {
    history,
    status, cityId: "error" in c ? null : c.id, zip: i.zip, categoryId: pre.categoryId, prefs, allergies: i.allergies.trim().slice(0, 1000) || null,
    termsVersion: terms.version, printedName: i.printedName.trim().slice(0, 120), signature: i.signature, signedAt: now,
    ackTerms: true, ackRisk: true, ackNoGuarantee: true, mediaOk: true, ip: i.ip ?? null, userAgent: (i.userAgent ?? "").slice(0, 300) || null,
    ...(minor && !guardianOk ? { guardianSignedAt: null, guardianSignature: null, guardianPrinted: null } : {}), statusNote: null, updatedAt: now,
  };
  const [row] = await db.insert(classroomEnrollments).values({ userId, kind: i.kind, ...v }).onConflictDoUpdate({ target: [classroomEnrollments.userId, classroomEnrollments.kind], set: v }).returning();
  if (status === "pending_guardian") await sendGuardianLink(row.id);
  else await inbox(userId, { kind: "classroom", title: i.kind === "pro" ? "You're enrolled in Nearest Classroom" : "You're enrolled as a Nearest Model", body: "We'll let you know when a workshop opens near you. Your signed agreement is in your account.", href: i.kind === "pro" ? "/pro/home#classroom" : "/account#classroom" });
  return { ok: true as const, id: row.id, status };
}

/* ── Parent / legal guardian (under 18) ── */

export async function sendGuardianLink(id: string) {
  const e = await db.query.classroomEnrollments.findFirst({ where: eq(classroomEnrollments.id, id) });
  if (!e || e.status !== "pending_guardian") return { error: "This enrollment isn't waiting for a parent or guardian." };
  const [u, p] = await Promise.all([db.query.users.findFirst({ where: eq(users.id, e.userId) }), db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, e.userId) })]);
  const to = e.guardianEmail || p?.guardianEmail;
  if (!to) return { error: "We don't have a parent or guardian email on your account yet." };
  const { randomBytes, createHash } = await import("node:crypto");
  const token = randomBytes(24).toString("hex");
  await db.update(classroomEnrollments).set({ guardianEmail: to, guardianTokenHash: createHash("sha256").update(token).digest("hex"), guardianSentAt: new Date() }).where(eq(classroomEnrollments.id, id));
  await sendEmail({ to, subject: `Please sign for ${u?.firstName ?? "your student"} — Nearest Classroom`, eyebrow: "Nearest Classroom", heading: `${u?.firstName ?? "Your student"} wants to become a Nearest Model`,
    lines: [`${u?.firstName ?? "Your student"} enrolled to receive complimentary hairstyling opportunities through Nearest's hands-on training workshops and model calls.`, "Because they're under 18, a parent or legal guardian needs to read the Nearest Classroom Terms and sign before the enrollment is complete. It's free — there are no fees."],
    button: { label: "Read and sign", url: `${SITE_URL}/classroom/guardian/${token}` } }).catch(() => null);
  return { ok: true as const, to };
}

export async function enrollmentByGuardianToken(token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256").update(token).digest("hex");
  const r = (await db.select({ e: classroomEnrollments, first: users.firstName, last: users.lastName }).from(classroomEnrollments).innerJoin(users, eq(users.id, classroomEnrollments.userId)).where(eq(classroomEnrollments.guardianTokenHash, h)).limit(1))[0];
  return r ?? null;
}

export async function signAsGuardian(token: string, g: { name: string; relationship: string; phone: string; email: string; printed: string; signature: string; acks: boolean; media: boolean; termsVersion: string; ip?: string | null }) {
  const found = await enrollmentByGuardianToken(token);
  if (!found || found.e.status !== "pending_guardian") return { error: "This link has already been used or is no longer active." };
  const terms = await getTerms();
  if (g.termsVersion !== terms.version) return { error: "The Terms were just updated. Read them again before you sign." };
  if (!g.name.trim() || g.name.trim().split(/\s+/).length < 2) return { error: "Enter your full legal name." };
  if (!g.relationship.trim()) return { error: "Tell us your relationship to the student." };
  if (!/^\S+@\S+\.\S+$/.test(g.email.trim())) return { error: "Enter your email address." };
  if (g.phone.replace(/\D/g, "").length < 10) return { error: "Enter your phone number." };
  if (!g.acks) return { error: "Tick both boxes to agree." };
  if (!g.media) return { error: "The photo and video consent is required to take part in workshops." };
  if (g.printed.trim().split(/\s+/).length < 2) return { error: "Type your printed full legal name." };
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,}$/.test(g.signature) || g.signature.length > 200_000) return { error: "Sign in the signature box." };
  const [row] = await db.update(classroomEnrollments).set({
    status: "active", guardianName: g.name.trim().slice(0, 120), guardianRelationship: g.relationship.trim().slice(0, 60), guardianPhone: g.phone.trim().slice(0, 30), guardianSignerEmail: g.email.trim().slice(0, 160),
    guardianPrinted: g.printed.trim().slice(0, 120), guardianSignature: g.signature, guardianSignedAt: new Date(), guardianIp: g.ip ?? null, guardianTokenHash: null, updatedAt: new Date(),
  }).where(and(eq(classroomEnrollments.id, found.e.id), eq(classroomEnrollments.status, "pending_guardian"))).returning();
  if (!row) return { error: "This link has already been used." };
  await inbox(row.userId, { kind: "classroom", title: "You're enrolled as a Nearest Model", body: "Your parent or guardian signed. We'll let you know when a workshop opens near you.", href: "/account#classroom" });
  return { ok: true as const, first: found.first };
}

/** An active model enrollment on the current Terms — stands in for the per-class waiver (null = none). */
export async function classroomWaiver(userId: string) {
  const [e, terms] = await Promise.all([enrollmentFor(userId, "model"), getTerms()]);
  return e && e.status === "active" && e.termsVersion === terms.version ? e : null;
}

/* ── Early access ── */

export type Phase = "open" | "soon" | "early";
type SeriesLike = { earlyAccessAt: Date | null; publicAt: Date | null; publishedAt?: Date | null };
export function phaseOf(s: SeriesLike, now = new Date()): Phase {
  if (s.publicAt && now >= s.publicAt) return "open";
  if (s.earlyAccessAt && now < s.earlyAccessAt) return "soon";
  if (s.publicAt && now < s.publicAt) return "early";
  return "open";
}
export const fmtWhen = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** null = they may register now. During early access only active Classroom members on that side may. */
export async function earlyProblem(s: SeriesLike, userId: string | null, side: "pro" | "student") {
  const ph = phaseOf(s);
  if (ph === "open") return null;
  if (ph === "soon") return `Registration opens ${fmtWhen(s.earlyAccessAt!)} for Nearest Classroom members, and to everyone ${s.publicAt ? fmtWhen(s.publicAt) : "after that"}.`;
  if (userId) {
    const e = await enrollmentFor(userId, sideKind(side));
    if (e?.status === "active") return null;
  }
  return `Early access: right now only Nearest Classroom members can register. It opens to everyone ${fmtWhen(s.publicAt!)}. Enroll free to get early access.`;
}

/* ── Notify enrolled people when a workshop is published ── */

export async function workshopAudience(s: { id: string; categoryIds: number[]; categoryId: number | null; cityIds: number[] | null }) {
  const cats = s.categoryIds.length ? s.categoryIds : s.categoryId ? [s.categoryId] : [];
  const pros = await db.select({ userId: classroomEnrollments.userId, email: users.email, first: users.firstName }).from(classroomEnrollments).innerJoin(users, eq(users.id, classroomEnrollments.userId))
    .where(and(eq(classroomEnrollments.kind, "pro"), eq(classroomEnrollments.status, "active"),
      cats.length ? sql`(${classroomEnrollments.categoryId} is null or ${classroomEnrollments.categoryId} in (${sql.join(cats.map((c) => sql`${c}`), sql`, `)}))` : sql`true`,
      s.cityIds?.length ? sql`${classroomEnrollments.cityId} in (${sql.join(s.cityIds.map((c) => sql`${c}`), sql`, `)})` : sql`true`));
  const models = await db.select({ userId: classroomEnrollments.userId, email: users.email, first: users.firstName, type: users.accountType, verified: studentProfiles.verificationStatus }).from(classroomEnrollments).innerJoin(users, eq(users.id, classroomEnrollments.userId))
    .leftJoin(studentProfiles, eq(studentProfiles.userId, classroomEnrollments.userId))
    .where(and(eq(classroomEnrollments.kind, "model"), eq(classroomEnrollments.status, "active"), s.cityIds?.length ? sql`${classroomEnrollments.cityId} in (${sql.join(s.cityIds.map((c) => sql`${c}`), sql`, `)})` : sql`true`));
  models.sort((a, b) => Number(b.verified === "verified") - Number(a.verified === "verified")); // verified students first
  return { pros, models, students: models.filter((m) => m.verified === "verified").length };
}

/** Bell + email to every eligible enrolled participant (once per class unless forced). */
export async function notifyWorkshop(seriesId: string, force = false) {
  const s = await db.query.classSeries.findFirst({ where: eq(classSeries.id, seriesId) });
  if (!s || s.status !== "published") return { pros: 0, models: 0, skipped: true };
  const mark = `classroom.notified.${s.id}`;
  if (!force && (await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, mark) }))) return { pros: 0, models: 0, skipped: true };
  await db.insert(platformSettings).values({ key: mark, value: { at: new Date().toISOString() } }).onConflictDoUpdate({ target: platformSettings.key, set: { value: { at: new Date().toISOString() }, updatedAt: new Date() } });
  const { classPath, titleFor } = await import("./class-series");
  const a = await workshopAudience(s);
  const ph = phaseOf(s);
  const when = ph === "early" ? `You have early access until ${fmtWhen(s.publicAt!)}, when it opens to everyone.` : ph === "soon" ? `Early access opens ${fmtWhen(s.earlyAccessAt!)}.` : "Registration is open now.";
  const send = async (rows: { userId: string; email: string | null; first: string | null }[], side: "pro" | "student") => {
    const title = titleFor(s, side), href = classPath(s, side);
    for (const r of rows) {
      await inbox(r.userId, { kind: "classroom", title: side === "pro" ? `New free training: ${title}` : `New model call: ${title}`, body: when, href, refId: `classroom:${s.id}` });
      await sendEmail({ to: r.email, subject: side === "pro" ? `New free hands-on training: ${title}` : `New complimentary model call: ${title}`, eyebrow: "Nearest Classroom", heading: title,
        lines: [`Hi ${r.first ?? "there"} — a new ${side === "pro" ? "hands-on training workshop" : "model call"} just opened through Nearest Classroom.`, when, "Pick your date on the workshop page. Your enrollment and signed agreement are already on file."],
        button: { label: "See the dates", url: `${SITE_URL}${href}` } }).catch(() => null);
    }
  };
  await send(a.pros, "pro");
  await send(a.models, "student");
  return { pros: a.pros.length, models: a.models.length, skipped: false };
}

/* ── Participant dashboard ── */

export async function myClassroom(userId: string) {
  const [enrolls, terms] = await Promise.all([db.select().from(classroomEnrollments).where(eq(classroomEnrollments.userId, userId)), getTerms()]);
  const pub = await db.select().from(classSeries).where(eq(classSeries.status, "published")).orderBy(desc(classSeries.publishedAt));
  const holds = await db.select({ h: classHolds, d: classDates, s: classSeries }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(eq(classHolds.userId, userId)).orderBy(desc(classDates.startsAt));
  return { enrolls, terms, published: pub, holds };
}

/* ── Admin ── */

export type AdminFilters = { city?: string; zip?: string; from?: string; to?: string; account?: string; category?: string; student?: string; waiver?: string; guardian?: string; terms?: string; history?: string; status?: string };
export function readAdminFilters(sp: Record<string, string | string[] | undefined>): AdminFilters {
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 60) : "");
  const f: AdminFilters = {};
  for (const k of ["city", "zip", "from", "to", "account", "category", "student", "waiver", "guardian", "terms", "history", "status"] as const) { const v = g(k); if (v) f[k] = v; }
  return f;
}

export async function adminEnrollments(kind: Kind, f: AdminFilters) {
  const terms = await getTerms();
  const where = [eq(classroomEnrollments.kind, kind)];
  if (f.status) where.push(eq(classroomEnrollments.status, f.status)); else where.push(sql`${classroomEnrollments.status} <> 'removed'`);
  if (f.city && /^\d+$/.test(f.city)) where.push(eq(classroomEnrollments.cityId, Number(f.city)));
  if (f.zip) where.push(sql`${classroomEnrollments.zip} like ${f.zip.replace(/\D/g, "") + "%"}`);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) where.push(sql`${classroomEnrollments.createdAt} >= ${f.from}::date`);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) where.push(sql`${classroomEnrollments.createdAt} < (${f.to}::date + 1)`);
  if (f.category && /^\d+$/.test(f.category)) where.push(eq(classroomEnrollments.categoryId, Number(f.category)));
  if (f.account === "active") where.push(sql`${users.status}::text = 'active'`);
  if (f.account === "inactive") where.push(sql`${users.status}::text <> 'active'`);
  if (f.student === "verified") where.push(sql`${studentProfiles.verificationStatus} = 'verified'`);
  if (f.student === "unverified") where.push(sql`${users.accountType} = 'student' and coalesce(${studentProfiles.verificationStatus}::text, 'unverified') <> 'verified'`);
  if (f.student === "nonstudent") where.push(sql`${users.accountType} <> 'student'`);
  if (f.waiver === "signed") where.push(sql`${classroomEnrollments.status} = 'active'`);
  if (f.waiver === "pending") where.push(sql`${classroomEnrollments.status} = 'pending_guardian'`);
  if (f.guardian === "waiting") where.push(sql`${classroomEnrollments.status} = 'pending_guardian'`);
  if (f.guardian === "signed") where.push(sql`${classroomEnrollments.guardianSignedAt} is not null`);
  if (f.guardian === "na") where.push(sql`${classroomEnrollments.guardianEmail} is null and ${classroomEnrollments.guardianSignedAt} is null`);
  if (f.terms === "current") where.push(eq(classroomEnrollments.termsVersion, terms.version));
  if (f.terms === "old") where.push(sql`${classroomEnrollments.termsVersion} <> ${terms.version}`);
  const histSql = sql<number>`(select count(*)::int from class_holds h where h.user_id = ${classroomEnrollments.userId} and h.side = ${kind === "pro" ? "pro" : "student"} and h.status in ('held','ready','waiver','signed'))`;
  if (f.history === "none") where.push(sql`${histSql} = 0`);
  if (f.history === "some") where.push(sql`${histSql} > 0`);
  const rows = await db.select({ e: classroomEnrollments, first: users.firstName, last: users.lastName, email: users.email, phone: users.phone, type: users.accountType, accountStatus: users.status, verified: studentProfiles.verificationStatus, city: cities.name, cityState: cities.state, category: categories.name, workshops: histSql })
    .from(classroomEnrollments).innerJoin(users, eq(users.id, classroomEnrollments.userId)).leftJoin(studentProfiles, eq(studentProfiles.userId, classroomEnrollments.userId))
    .leftJoin(cities, eq(cities.id, classroomEnrollments.cityId)).leftJoin(categories, eq(categories.id, classroomEnrollments.categoryId))
    .where(and(...where)).orderBy(desc(classroomEnrollments.createdAt)).limit(1000);
  return { rows, termsVersion: terms.version };
}

export async function adminCounts() {
  const terms = await getTerms();
  const r = await db.execute<{ kind: string; total: number; pending: number; old: number; students: number }>(sql`
    select e.kind, count(*)::int as total, count(*) filter (where e.status = 'pending_guardian')::int as pending,
      count(*) filter (where e.terms_version <> ${terms.version})::int as old,
      count(*) filter (where sp.verification_status = 'verified')::int as students
    from classroom_enrollments e left join student_profiles sp on sp.user_id = e.user_id where e.status <> 'removed' group by e.kind`);
  const by = Object.fromEntries(r.rows.map((x) => [x.kind, x]));
  return { pro: Number(by.pro?.total ?? 0), model: Number(by.model?.total ?? 0), students: Number(by.model?.students ?? 0), pending: Number(by.model?.pending ?? 0) + Number(by.pro?.pending ?? 0), old: Number(by.pro?.old ?? 0) + Number(by.model?.old ?? 0) };
}

export async function filterChoices() {
  const cs = await db.selectDistinct({ id: cities.id, name: cities.name, state: cities.state }).from(classroomEnrollments).innerJoin(cities, eq(cities.id, classroomEnrollments.cityId)).orderBy(asc(cities.name));
  const cats = await db.selectDistinct({ id: categories.id, name: categories.name }).from(classroomEnrollments).innerJoin(categories, eq(categories.id, classroomEnrollments.categoryId)).orderBy(asc(categories.name));
  return { cities: cs, categories: cats };
}

export async function enrollmentDetail(id: string) {
  const r = (await db.select({ e: classroomEnrollments, first: users.firstName, last: users.lastName, email: users.email, phone: users.phone, type: users.accountType, dob: users.dateOfBirth, verified: studentProfiles.verificationStatus, city: cities.name, cityState: cities.state, category: categories.name })
    .from(classroomEnrollments).innerJoin(users, eq(users.id, classroomEnrollments.userId)).leftJoin(studentProfiles, eq(studentProfiles.userId, classroomEnrollments.userId))
    .leftJoin(cities, eq(cities.id, classroomEnrollments.cityId)).leftJoin(categories, eq(categories.id, classroomEnrollments.categoryId)).where(eq(classroomEnrollments.id, id)).limit(1))[0];
  if (!r) return null;
  const holds = await db.select({ h: classHolds, d: classDates, title: classSeries.title, studentTitle: classSeries.studentTitle }).from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .where(and(eq(classHolds.userId, r.e.userId), eq(classHolds.side, r.e.kind === "pro" ? "pro" : "student"))).orderBy(desc(classDates.startsAt));
  return { ...r, holds };
}

/* ── Return after making an account ── */

export async function rememberClassroom(kind: Kind) {
  (await cookies()).set(CLASSROOM_COOKIE, kind, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 14 });
}
/** Right after an account is made: back to finish their Classroom enrollment. */
export async function classroomAfterAccount(): Promise<string | null> {
  try {
    const k = (await cookies()).get(CLASSROOM_COOKIE)?.value;
    return isKind(k) ? `/classroom/${k}` : null;
  } catch { return null; }
}

export const shirtOf = (e: { prefs: Record<string, string | string[]> }) => (typeof e.prefs?.shirt === "string" ? e.prefs.shirt : "");
export const listOf = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");
