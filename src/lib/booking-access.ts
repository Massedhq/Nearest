import "server-only";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, bookings, users } from "@/db";
import { getViewer } from "@/lib/viewer";

/**
 * Who is opening a booking link from an email or notification (2026-12-13 fix). "View appointment" used to show a
 * bare 404 whenever the browser was signed in to a different Nearest account than the one that booked (a phone's
 * email app often opens links in a browser signed in as someone else). Now:
 *  - not signed in → sign in, then straight back to this booking;
 *  - the professional on the booking → their appointment page; an owner/staff → Admin → Bookings → All details;
 *  - someone else → "This appointment is on a different account" with the booker's email (masked) and Switch account.
 */
export async function bookingAccess(id: string, path: string): Promise<{ ok: true } | { other: string } | { missing: true }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return { missing: true };
  const viewer = await getViewer();
  if (!viewer?.user) redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  const b = await db.query.bookings.findFirst({ where: eq(bookings.id, id), columns: { id: true, studentId: true, proId: true } });
  if (!b) return { missing: true };
  if (b.studentId === viewer.user.id) return { ok: true };
  if (b.proId === viewer.user.id) redirect(`/pro/appointments/${b.id}`);
  if (viewer.admin) redirect(`/admin/bookings/${b.id}`);
  const booker = await db.query.users.findFirst({ where: eq(users.id, b.studentId), columns: { email: true } });
  return { other: maskEmail(booker?.email ?? "") };
}

/** "ma*****@gmail.com" — enough to recognize your own email, never the whole thing. */
export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!name || !domain) return "the email you booked with";
  return `${name.slice(0, 2)}${"*".repeat(Math.max(3, name.length - 2))}@${domain}`;
}
