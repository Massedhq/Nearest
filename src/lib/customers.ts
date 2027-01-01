import "server-only";
import { redirect } from "next/navigation";
import { db, users } from "@/db";
import { getViewer, clerkContact } from "./viewer";
import { validName, validDob, ageFrom } from "./validate";

/**
 * Partner clients (2026-11-09): anyone can book a Nearest Partner from the partner's own page (/link/<slug>).
 * They make a quick account — name, date of birth (18+), email verified with a code, optional phone — with no school
 * or ID check. accountType "customer". They only ever book partners; the student app stays verified students only.
 */
export const CUSTOMER_MIN_AGE = 18;

/** Only same-site partner booking paths may be returned to after sign-up / sign-in. */
export function safePartnerNext(raw: string | null | undefined) {
  if (raw === "/calls") return raw;
  if (raw === "/classroom/model") return raw; // Nearest Classroom: Become a Model (non-students, 2026-12-28)
  if (raw && /^\/(class|model-call)\/[a-z0-9-]{1,60}(\/hold)?$/.test(raw)) return raw; // free class model call (non-students, 2026-12-25) // "I'm not a student" on the front page (/join, 2026-12-23)
  if (raw && /^\/book\/class\/[0-9a-f-]{36}$/.test(raw)) return raw; // Model Call Class share link (/mc/<id>, 2026-11-28)
  return raw && /^\/link\/[a-z0-9-]{2,40}(\/[A-Za-z0-9/?&=%,._-]*)?$/.test(raw) ? raw : null;
}

/** Called right after the email code: builds the customer account from what they typed on the sign-up screen. */
export async function createCustomerFromSignUp(): Promise<"created" | "exists" | "problem" | "other"> {
  const viewer = await getViewer();
  if (!viewer) return "problem";
  if (viewer.user) return "exists";
  const c = await clerkContact();
  if (c && c.door !== "customer") return "other"; // a student/pro/rep sign-up that isn't finished goes its own way
  const firstName = c?.clerkUser.firstName?.trim() ?? "";
  const lastName = c?.clerkUser.lastName?.trim() ?? "";
  if (!c?.email || !c.emailVerifiedAt || !c.dob || !validDob(c.dob) || !validName(firstName) || !validName(lastName)) return "problem";
  if (ageFrom(c.dob) < CUSTOMER_MIN_AGE) return "problem";
  const made = await db.insert(users).values({
    clerkUserId: viewer.clerkUserId, accountType: "customer", firstName, lastName, dateOfBirth: c.dob,
    phone: c.phone ?? c.typedPhone, phoneVerifiedAt: c.phoneVerifiedAt, email: c.email, emailVerifiedAt: c.emailVerifiedAt,
  }).onConflictDoNothing().returning({ id: users.id });
  // Growth Partner customer link (credits customers only when the owner turns public customers on, 2026-12-30).
  if (made[0]) await (await import("@/lib/growth/attribution")).attachFromCookie(made[0].id);
  if (made[0]) await (await import("@/lib/home-stats")).linkHomeSession(made[0].id); // home page analytics
  return "created";
}

/** Anyone signed in with a Nearest account can book a partner (customers, students, professionals, owners). */
export async function requirePartnerBooker(slug: string, here: string) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/link/${slug}/join?next=${encodeURIComponent(here)}`);
  if (!viewer.user) redirect(`/customer/finish?next=${encodeURIComponent(here)}`);
  if (viewer.user.status === "deactivated") redirect("/");
  return viewer.user;
}
