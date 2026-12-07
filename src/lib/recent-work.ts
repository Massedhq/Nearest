import { and, desc, eq, sql } from "drizzle-orm";
import { db, bookings, users } from "@/db";
import type { ReviewMediaItem } from "./review-media";

/**
 * "Recent bookings" gallery (2026-12-06, owner): the photos/videos a professional took at real appointments
 * (bookings.review_media). Public screens show only what the client APPROVED (review_media_consent = "approved") and
 * never the client's name. Each side keeps its own work: a partner-page booking shows on the partner side, a student
 * booking on the student side.
 */
export type WorkItem = ReviewMediaItem & { bookingId: string; serviceId: string | null; serviceName: string; at: Date; consent: string | null; clientFirst: string | null };

export async function recentWork(proId: string, opts: { channel?: "student" | "partner" | null; serviceId?: string; approvedOnly?: boolean; limit?: number } = {}) {
  const rows = await db
    .select({ id: bookings.id, serviceId: bookings.serviceId, serviceName: bookings.serviceName, startsAt: bookings.startsAt, media: bookings.reviewMedia, consent: bookings.reviewMediaConsent, first: users.firstName })
    .from(bookings).innerJoin(users, eq(users.id, bookings.studentId))
    .where(and(
      eq(bookings.proId, proId),
      sql`jsonb_array_length(coalesce(${bookings.reviewMedia}, '[]'::jsonb)) > 0`,
      opts.channel ? eq(bookings.channel, opts.channel) : undefined,
      opts.serviceId ? eq(bookings.serviceId, opts.serviceId) : undefined,
      opts.approvedOnly === false ? undefined : eq(bookings.reviewMediaConsent, "approved"),
    ))
    .orderBy(desc(bookings.startsAt)).limit(40);
  const out: WorkItem[] = [];
  for (const r of rows) for (const m of r.media ?? []) out.push({ ...m, bookingId: r.id, serviceId: r.serviceId, serviceName: r.serviceName, at: r.startsAt, consent: r.consent, clientFirst: r.first });
  return out.slice(0, opts.limit ?? 24);
}
