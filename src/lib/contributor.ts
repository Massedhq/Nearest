import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, bookings, nearestCards, nearestCardBatches } from "@/db";

/**
 * Community Contributor badge (2026-12-22, owner): a professional earns it once their one free service is DONE —
 * a booking paid with a free Nearest Card / free-service voucher that reached status "completed". Cancelled, expired
 * or no-show bookings never count (their free service stays open). Nothing is stored: the badge follows the bookings.
 * Returns when it was earned, or null.
 */
export async function contributorSince(proId: string): Promise<Date | null> {
  const [row] = await db.select({ at: sql<Date | null>`min(coalesce(${bookings.releasedAt}, ${bookings.endsAt}))` })
    .from(bookings)
    .innerJoin(nearestCards, eq(nearestCards.id, bookings.cardId))
    .innerJoin(nearestCardBatches, eq(nearestCardBatches.id, nearestCards.batchId))
    .where(and(eq(bookings.proId, proId), eq(nearestCardBatches.kind, "free"), eq(bookings.status, "completed"), sql`${bookings.paidAt} is not null`));
  return row?.at ? new Date(row.at) : null;
}

/** "December 2026" in Central time. */
export function earnedLabel(d: Date) {
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "America/Chicago" });
}
