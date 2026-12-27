"use server";
import { headers } from "next/headers";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, modelWaitlist } from "@/db";
import { notifyAdmins } from "@/lib/outreach";
import { sendEmail } from "@/lib/email";
import { normEmail } from "@/lib/partners";
import { US_STATES } from "@/lib/markets";

type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);

/** Public (2026-12-27, owner): a non-student signs up to participate as a model from "I am not a student". No account needed. */
export async function joinModelWaitlist(_: FormState, form: FormData): Promise<FormState> {
  const done = "You're signed up! We'll email you when a model spot opens for you. Want a guaranteed seat? Invite a student you know and come together.";
  if (s(form, "website", 200)) return { ok: done }; // honeypot
  const name = s(form, "name", 120);
  const email = normEmail(s(form, "email", 200));
  const city = s(form, "city", 80);
  const state = s(form, "state", 2).toUpperCase();
  if (name.length < 2) return { error: "Enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a working email address." };
  if (!city) return { error: "Enter your city." };
  if (!US_STATES.some(([a]) => a === state)) return { error: "Pick your state." };
  if (form.get("adult") !== "on") return { error: "Non-student models must be 18 or older." };
  if (form.get("agree") !== "on") return { error: "Check the box so we can email you when a spot opens." };

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  if (ip) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(modelWaitlist)
      .where(and(eq(modelWaitlist.ip, ip), gte(modelWaitlist.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= 5) return { error: "Too many sign-ups from this connection. Try again in an hour." };
  }
  const existing = await db.query.modelWaitlist.findFirst({ where: eq(modelWaitlist.email, email) });
  if (existing) {
    if (existing.status !== "waiting") await db.update(modelWaitlist).set({ status: "waiting", name, city, state }).where(eq(modelWaitlist.id, existing.id));
    return { ok: "You're already signed up — we'll email you when a model spot opens for you." };
  }
  await db.insert(modelWaitlist).values({ name, email, city, state, ip });
  try {
    const mainId = await (await import("@/lib/partner")).mainOwnerId();
    await notifyAdmins({ kind: "class", title: "New non-student model sign-up", body: `${name} · ${city}, ${state}`, href: "/admin/free-classes#nonstudent-models" }, mainId ? [mainId] : undefined);
  } catch { /* never block the sign-up */ }
  sendEmail({
    to: email, subject: "You're signed up to be a Nearest model", eyebrow: "Nearest · Model sign-up", heading: `Thanks, ${name.split(" ")[0]}.`,
    lines: ["Students get priority for model spots. When a spot opens for you, we'll email you the link to pick your date.", "Want a guaranteed seat? Invite a student you know and attend the class together."],
  }).catch(() => {});
  return { ok: done };
}
