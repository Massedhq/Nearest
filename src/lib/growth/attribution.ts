import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { db, users, professionalProfiles, growthPartners, growthReferrals, growthLinkClicks } from "@/db";
import { getRules, partnerByCode, linksOn, normEmail, normPhone, notifyPartner, type Partner } from "./core";

/** Which partner's link this visitor opened first (code), remembered on this device. */
export const REF_COOKIE = "nearest_gp";
/** A partner's "invite a partner" link (code), used only for applications to the program. */
export const BY_COOKIE = "nearest_gp_by";
/** An owner-made invitation token for the program. */
export const INV_COOKIE = "nearest_gp_inv";

const day = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

/**
 * usenearest.com/grow/p|c|i/CODE — count the tap and remember the partner. First link wins: a visitor who already opened
 * another partner's link keeps that one. Links of a partner who isn't active (or hasn't signed an update) just open the page.
 */
export async function growthClick(req: Request, code: string, kind: "p" | "c" | "i") {
  const dest = new URL(kind === "p" ? "/pro/sign-up" : kind === "c" ? "/sign-up" : "/growth", req.url);
  const p = await partnerByCode(code);
  const on = await linksOn(p);
  const res = NextResponse.redirect(dest);
  if (!p || !on) return res;
  await db.insert(growthLinkClicks).values({ partnerId: p.id, kind, day: day(), clicks: 1 })
    .onConflictDoUpdate({ target: [growthLinkClicks.partnerId, growthLinkClicks.kind, growthLinkClicks.day], set: { clicks: sql`${growthLinkClicks.clicks} + 1` } });
  const rules = await getRules();
  const jar = await cookies();
  const opts = { maxAge: 60 * 60 * 24 * rules.cookieDays, path: "/", sameSite: "lax" as const, secure: true, httpOnly: true };
  if (kind === "i") {
    if (!jar.get(BY_COOKIE)?.value) res.cookies.set(BY_COOKIE, p.code!, { ...opts, maxAge: 60 * 60 * 24 * 14 });
  } else {
    const current = await partnerByCode(jar.get(REF_COOKIE)?.value);
    if (!current || !(await linksOn(current))) res.cookies.set(REF_COOKIE, p.code!, opts);
  }
  return res;
}

/** Why an account can't be credited to this partner (null = it can). Pure check, used by attach and by tests. */
export function attributionProblem(p: Pick<Partner, "userId" | "emailNorm" | "phoneNorm">, u: Pick<typeof users.$inferSelect, "id" | "email" | "phone" | "repId" | "referredByPartner" | "accountType">, proReferredBy: string | null, publicCustomers: boolean) {
  if (u.id === p.userId) return "self";
  if (u.email && normEmail(u.email) === p.emailNorm) return "self";
  if (u.phone && normPhone(u.phone) && normPhone(u.phone) === p.phoneNorm) return "self";
  if (u.repId || u.referredByPartner || proReferredBy) return "credited"; // a rep's or an owner's link came first
  if (u.accountType === "customer" && !publicCustomers) return "customers_off";
  if (u.accountType === "staff") return "staff";
  return null;
}

/**
 * Called right after a professional, student or customer account is created. Credits the partner whose link they opened
 * (cookie), once and for good. Never throws into sign-up.
 */
export async function attachFromCookie(userId: string) {
  try {
    const p = await partnerByCode((await cookies()).get(REF_COOKIE)?.value);
    if (!p || !(await linksOn(p))) return null;
    return await attachReferral(p, userId);
  } catch (e) { console.error("growth attach", e); return null; }
}

export async function attachReferral(p: Partner, userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u) return null;
  const pro = u.accountType === "professional" ? await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId), columns: { referredBy: true } }) : null;
  const rules = await getRules();
  if (attributionProblem(p, u, pro?.referredBy ?? null, rules.publicCustomers)) return null;
  const side = u.accountType === "professional" ? "pro" : "customer";
  const level = Math.min(3, Math.max(1, p.level));
  const [row] = await db.insert(growthReferrals).values({
    userId, partnerId: p.id, side, accountKind: u.accountType, rateCents: rules.rates[level - 1], level,
  }).onConflictDoNothing().returning();
  if (row) {
    await notifyPartner(p, { ref: `ref:${row.id}`, title: side === "pro" ? "A professional signed up with your link" : "A customer signed up with your link",
      body: "They count as verified once Nearest verifies them. You earn when they complete paid bookings.", href: "/growth/dashboard?tab=network", email: p.notify?.referrals !== false });
  }
  return row ?? null;
}

/** Owner-made invitation or a partner's invite link that let this browser apply. */
export async function applyContext() {
  const jar = await cookies();
  const tok = jar.get(INV_COOKIE)?.value ?? "";
  const { growthInvites } = await import("@/db");
  const inv = /^[0-9a-f]{48}$/.test(tok) ? await db.query.growthInvites.findFirst({ where: eq(growthInvites.token, tok) }) : null;
  const invOk = inv && inv.status === "active" && inv.uses < inv.maxUses && inv.expiresAt.getTime() > Date.now() ? inv : null;
  const by = await partnerByCode(jar.get(BY_COOKIE)?.value);
  const byOk = by && by.status === "active" ? by : null;
  return { invite: invOk, by: byOk, expired: Boolean(inv && !invOk) };
}

export async function partnerName(id: string) {
  const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, id), columns: { displayName: true } });
  return p?.displayName ?? "";
}

