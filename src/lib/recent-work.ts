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

/**
 * Service galleries (2026-12-07, owner): every service's photo grows into a gallery of the pro's own approved
 * appointment photos from bookings of THAT service (newest first). Matched by service id, or by name because saving
 * the menu replaces service rows (and a booking's name may carry add-ons: "Cornrows + Beads").
 */
export type GalleryItem = { id: string; kind: "image" | "video"; url: string; at: Date };
export async function serviceGalleries(proId: string, services: { id: string; name: string }[], perService = 12) {
  const out = new Map<string, GalleryItem[]>();
  if (!services.length) return out;
  const rows = await db
    .select({ serviceId: bookings.serviceId, serviceName: bookings.serviceName, startsAt: bookings.startsAt, media: bookings.reviewMedia })
    .from(bookings)
    .where(and(eq(bookings.proId, proId), eq(bookings.reviewMediaConsent, "approved"), sql`jsonb_array_length(coalesce(${bookings.reviewMedia}, '[]'::jsonb)) > 0`))
    .orderBy(desc(bookings.startsAt)).limit(300);
  const norm = (x: string) => x.trim().toLowerCase();
  for (const s of services) {
    const n = norm(s.name);
    const list: GalleryItem[] = [];
    for (const r of rows) {
      const bn = norm(r.serviceName ?? "");
      if (r.serviceId !== s.id && bn !== n && !bn.startsWith(`${n} + `)) continue;
      for (const m of r.media ?? []) if (list.length < perService) list.push({ id: m.id, kind: m.kind, url: m.url, at: r.startsAt });
    }
    out.set(s.id, list);
  }
  return out;
}
