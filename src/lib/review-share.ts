import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, bookings, proServices, users } from "@/db";
import { getSettings } from "@/lib/settings";
import { isAdult } from "@/lib/age";
import type { ReviewMediaItem } from "@/lib/review-media";

type Booking = typeof bookings.$inferSelect;

/**
 * Shared rules for review photos/videos (2026-12-14, owner).
 *  - fillServicePhoto: when a booking's photos become public and the professional has no photo on that service yet,
 *    the newest approved photo becomes the service photo (matched by service id, else by name — menus are replaced
 *    wholesale, so ids change).
 *  - autoApproveReviewMedia (cron): a client who was asked and didn't answer within review.media_auto_days days is
 *    taken as a yes — ADULTS ONLY. Under-18 students are never auto-approved; their photos wait for a real answer.
 */
export async function fillServicePhoto(bookingId: string) {
  const b = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b || b.reviewMediaConsent !== "approved") return;
  const photo = [...(b.reviewMedia ?? [])].reverse().find((m) => m.kind === "image")?.url;
  if (!photo) return;
  const base = b.serviceName.split(" + ")[0].trim().toLowerCase();
  const rows = await db.select({ id: proServices.id, name: proServices.name }).from(proServices)
    .where(and(eq(proServices.userId, b.proId), isNull(proServices.photoUrl)));
  const target = rows.find((r) => r.id === b.serviceId) ?? rows.find((r) => r.name.trim().toLowerCase() === base);
  if (target) await db.update(proServices).set({ photoUrl: photo }).where(and(eq(proServices.id, target.id), isNull(proServices.photoUrl)));
}

/** Can this client's photos be approved for them when they don't answer? Adults (and partner clients, all 18+) only. */
export async function autoApproveAllowed(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { dateOfBirth: true, accountType: true } });
  if (!u) return false;
  return u.accountType === "customer" || isAdult(u.dateOfBirth);
}

/** When an adult client's answer is due (null = no auto-approval for this booking). */
export async function autoApproveAt(b: Pick<Booking, "reviewMediaConsent" | "reviewMediaAskedAt" | "studentId">) {
  if (b.reviewMediaConsent !== "asked" || !b.reviewMediaAskedAt) return null;
  if (!(await autoApproveAllowed(b.studentId))) return null;
  const days = Math.max(1, Number((await getSettings())["review.media_auto_days"] ?? 3));
  return new Date(b.reviewMediaAskedAt.getTime() + days * 86400000);
}

export async function autoApproveReviewMedia() {
  const days = Math.max(1, Number((await getSettings())["review.media_auto_days"] ?? 3));
  const due = (await db.execute(sql`select b.id, b.student_id, b.pro_id, b.service_name from bookings b join users u on u.id = b.student_id
    where b.review_media_consent = 'asked' and b.review_media_asked_at < now() - (${days} || ' days')::interval
      and (u.account_type = 'customer' or (u.date_of_birth is not null and u.date_of_birth <= (now() at time zone 'America/Chicago')::date - interval '18 years'))
    limit 50`)).rows as { id: string; student_id: string; pro_id: string; service_name: string }[];
  const { inbox } = await import("@/lib/inbox");
  for (const r of due) {
    const done = await db.update(bookings).set({ reviewMediaConsent: "approved" }).where(and(eq(bookings.id, r.id), eq(bookings.reviewMediaConsent, "asked"))).returning({ id: bookings.id });
    if (!done.length) continue;
    await fillServicePhoto(r.id).catch((e) => console.error(e));
    await inbox(r.student_id, { kind: "review_media", title: "Your appointment photos now show with your review", body: `${r.service_name} — you didn't answer within ${days} days. Change it anytime on the booking.`, href: `/bookings/${r.id}` }).catch(() => undefined);
    await inbox(r.pro_id, { kind: "review_media", title: "Your photos were approved", body: `${r.service_name} — your client didn't answer, so they now show with their review.`, href: `/pro/appointments/${r.id}` }).catch(() => undefined);
  }
  return { approved: due.length };
}

/** Put the client's shared Finish photos/video first on the review (replacing any earlier client items). */
export function withClientMedia(existing: ReviewMediaItem[], client: ReviewMediaItem[]) {
  return [...client.map((c) => ({ ...c, source: "client" as const })), ...existing.filter((m) => m.source !== "client")];
}
