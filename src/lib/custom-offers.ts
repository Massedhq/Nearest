import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, customOffers, professionalProfiles, users } from "@/db";

/**
 * Custom booking links (2026-12-12, owner): a professional builds a one-off service for one person and sends them a
 * private link (usenearest.com/o/<token>). Student side = booked in the student app by a verified student (the same
 * $150 limit, booking fee included). Partner side = booked through the partner page by anyone with an account (no limit).
 * One booking per link. Never listed in search, on profiles or on partner pages.
 */
export const OFFER_LIMITS = { nameMax: 80, aboutMax: 500, forMax: 60, minCents: 100, maxProCents: 100000, minMin: 15, maxMin: 600, days: [1, 3, 7, 14, 30] } as const;

export type CustomOffer = typeof customOffers.$inferSelect;

/** Bookings that hold the link: paid/confirmed/done, a request waiting, or a payment still in progress. */
const HOLDING = sql`(status in ('confirmed','completed','no_show','requested') or (status = 'pending_payment' and (hold_expires_at > now() or responded_at is not null)))`;

export async function offerByToken(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  return (await db.query.customOffers.findFirst({ where: eq(customOffers.token, token) })) ?? null;
}

/** The booking holding this link, if any. */
export async function offerBooking(offerId: string) {
  const r = (await db.execute(sql`select id, status, student_id, starts_at from bookings where custom_offer_id = ${offerId} and ${HOLDING} order by created_at desc limit 1`)).rows[0] as
    { id: string; status: string; student_id: string; starts_at: string } | undefined;
  return r ?? null;
}

export type OfferState = "open" | "booked" | "expired" | "cancelled";

export async function offerState(o: CustomOffer): Promise<OfferState> {
  if (o.status === "cancelled") return "cancelled";
  if (await offerBooking(o.id)) return "booked";
  if (o.expiresAt.getTime() < Date.now()) return "expired";
  return "open";
}

/** Why this person can't book this link right now (null = they can). */
export async function offerProblem(o: CustomOffer, userId: string | null) {
  const state = await offerState(o);
  if (state === "cancelled") return "This booking link was cancelled by the professional.";
  if (state === "expired") return "This booking link has expired. Ask your professional to send you a new one.";
  if (state === "booked") {
    const b = await offerBooking(o.id);
    return b && userId && b.student_id === userId ? "booked-by-you" : "This booking link has already been used.";
  }
  if (userId && userId === o.proId) return "This is your own booking link — send it to your client.";
  return null;
}

export function offerLink(base: string, token: string) {
  return `${base.replace(/\/$/, "")}/o/${token}`;
}

/** The pro's links, newest first, with where each one stands. */
export async function offersFor(proId: string) {
  const rows = await db.select().from(customOffers).where(eq(customOffers.proId, proId)).orderBy(desc(customOffers.createdAt)).limit(100);
  return Promise.all(rows.map(async (o) => {
    const b = await offerBooking(o.id);
    const who = b ? await db.query.users.findFirst({ where: eq(users.id, b.student_id), columns: { firstName: true } }) : null;
    return { o, state: await offerState(o), booking: b ? { id: b.id, status: b.status, startsAt: new Date(b.starts_at), first: who?.firstName ?? "Your client" } : null };
  }));
}

/** The professional behind a link, with their public name and slug. */
export async function offerPro(o: CustomOffer) {
  const [p] = await db.select({ p: professionalProfiles, first: users.firstName, last: users.lastName })
    .from(professionalProfiles).innerJoin(users, eq(users.id, professionalProfiles.userId))
    .where(and(eq(professionalProfiles.userId, o.proId))).limit(1);
  return p ?? null;
}
