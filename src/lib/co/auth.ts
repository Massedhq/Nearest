import "server-only";
import { createHmac, randomBytes, randomInt, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, coEmployees, coSessions, coLoginAttempts, coCampaigns } from "@/db";

/**
 * Caller sign-in for the Campaign Outreach CRM: an admin-issued numeric access number, no email or password.
 * - The number is 10 random digits (crypto.randomInt); only an HMAC of it is stored (co_employees.code_hash).
 * - 5 wrong numbers from one network in 15 minutes locks that network for 15 minutes.
 * - Sessions: random 32-byte token in an httpOnly cookie, only its SHA-256 is stored; they end after
 *   SESSION_HOURS, or IDLE_MINUTES without activity, at log out, or when an admin ends them / suspends / resets.
 */
export const CODE_LEN = 10;
export const COOKIE = "nearest_co";
const SESSION_HOURS = 12;
const IDLE_MINUTES = 120;
const LOCK_FAILS = 5;
const LOCK_MINUTES = 15;

const secret = () => process.env.CO_CODE_SECRET || process.env.CLERK_SECRET_KEY || "nearest-campaign-outreach";
export const hashCode = (code: string) => createHmac("sha256", secret()).update(`co:${code}`).digest("hex");
/** The access number encrypted for admins to see again and resend (owner, 2026-12-21). Sign-in still uses the hash. */
const encKey = () => createHash("sha256").update(`co-enc:${secret()}`).digest();
export function encryptCode(code: string) {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const body = Buffer.concat([c.update(code, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${body.toString("base64")}`;
}
export function decryptCode(enc: string | null | undefined) {
  if (!enc) return null;
  try {
    const [iv, tag, body] = enc.split(".").map((x) => Buffer.from(x, "base64"));
    const d = createDecipheriv("aes-256-gcm", encKey(), iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch { return null; }
}
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** A fresh access number that no other caller has. */
export async function newAccessCode() {
  for (let i = 0; i < 20; i++) {
    let code = String(randomInt(1, 10));
    while (code.length < CODE_LEN) code += String(randomInt(0, 10));
    const clash = await db.query.coEmployees.findFirst({ where: eq(coEmployees.codeHash, hashCode(code)), columns: { id: true } });
    if (!clash) return code;
  }
  throw new Error("Couldn't make a new access number. Try again.");
}

async function clientInfo() {
  const h = await headers();
  return { ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown", ua: (h.get("user-agent") ?? "").slice(0, 300) };
}
const centralToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());

/** Why this caller can't work right now (null = fine). */
export function accessProblem(e: typeof coEmployees.$inferSelect) {
  if (e.status === "suspended") return "Your access is paused. Contact Nearest administration.";
  if (e.status === "revoked" || e.trialStatus === "ended") return "Your access has ended.";
  if (e.codeExpiresAt && e.codeExpiresAt.getTime() < Date.now()) return "Your access number has expired. Contact Nearest administration for a new one.";
  if (e.endsOn && e.endsOn < centralToday()) return "Your access has ended.";
  if (e.startsOn && e.startsOn > centralToday()) return "Your access starts on " + e.startsOn + ".";
  return null;
}

export async function signInWithCode(raw: string): Promise<{ error?: string }> {
  const { ip, ua } = await clientInfo();
  const [{ fails }] = await db.select({ fails: sql<number>`count(*)::int` }).from(coLoginAttempts)
    .where(and(eq(coLoginAttempts.ip, ip), eq(coLoginAttempts.ok, false), gt(coLoginAttempts.at, sql`now() - (${LOCK_MINUTES} || ' minutes')::interval`)));
  if (fails >= LOCK_FAILS) return { error: `Too many incorrect access numbers. Try again in ${LOCK_MINUTES} minutes.` };
  const code = String(raw ?? "").replace(/\D/g, "");
  const e = code.length === CODE_LEN ? await db.query.coEmployees.findFirst({ where: eq(coEmployees.codeHash, hashCode(code)) }) : undefined;
  if (!e) {
    await db.insert(coLoginAttempts).values({ ip, ok: false, reason: "wrong number" });
    const left = LOCK_FAILS - fails - 1;
    return { error: left > 0 ? `That access number isn't valid. ${left} ${left === 1 ? "try" : "tries"} left before a ${LOCK_MINUTES}-minute lock.` : `Too many incorrect access numbers. Try again in ${LOCK_MINUTES} minutes.` };
  }
  const problem = accessProblem(e);
  if (problem) { await db.insert(coLoginAttempts).values({ ip, ok: false, employeeId: e.id, reason: problem }); return { error: problem }; }
  await openSession(e, ip, ua);
  return {};
}

/** Starts a caller session (cookie + hashed token) for an employee who has already been checked. */
async function openSession(e: typeof coEmployees.$inferSelect, ip: string, ua: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db.batch([
    db.insert(coSessions).values({ employeeId: e.id, tokenHash: hashToken(token), ip, userAgent: ua, expiresAt }),
    db.insert(coLoginAttempts).values({ ip, ok: true, employeeId: e.id }),
    db.update(coEmployees).set({ firstLoginAt: e.firstLoginAt ?? new Date(), lastActiveAt: new Date() }).where(eq(coEmployees.id, e.id)),
  ]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", expires: expiresAt });
}

/**
 * An owner working the list herself (2026-12-20): her own caller record (adminUserId = her Nearest user), made the
 * first time, then a normal caller session. The CALLER calls this only after requireAdmin() — never from a public page.
 * Her reports, follow-ups and assignments work exactly like a hired caller's; no trial and no access number.
 */
export async function openOwnerSession(adminUserId: string, first: string, last: string, campaignId: string | null): Promise<{ error?: string; created?: boolean }> {
  let e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.adminUserId, adminUserId) });
  let created = false;
  if (!e) {
    const [{ n }] = (await db.execute(sql`select coalesce(max(substring(employee_no from 2)::int), 0) n from co_employees where employee_no ~ '^E[0-9]+$'`)).rows as { n: number }[];
    const ins = await db.insert(coEmployees).values({
      employeeNo: `E${String(Number(n) + 1).padStart(2, "0")}`, firstName: first || "Owner", lastName: last || "", timeZone: "America/Chicago",
      campaignId, trialStatus: "approved", status: "active", adminUserId, createdBy: adminUserId,
    }).onConflictDoNothing().returning();
    e = ins[0] ?? (await db.query.coEmployees.findFirst({ where: eq(coEmployees.adminUserId, adminUserId) }));
    created = !!ins[0];
  }
  if (!e) return { error: "Couldn't open your calling workspace. Try again." };
  if (e.status !== "active" || e.trialStatus === "ended") {
    await db.update(coEmployees).set({ status: "active", trialStatus: "approved" }).where(eq(coEmployees.id, e.id));
    e = { ...e, status: "active", trialStatus: "approved" };
  }
  if (!e.campaignId && campaignId) { await db.update(coEmployees).set({ campaignId }).where(eq(coEmployees.id, e.id)); e = { ...e, campaignId }; }
  const { ip, ua } = await clientInfo();
  await openSession(e, ip, ua);
  return { created };
}

export type CoViewer = { employee: typeof coEmployees.$inferSelect; sessionId: string; campaign: typeof coCampaigns.$inferSelect | null };

/** The signed-in caller, or null. Checks the session AND the caller's current access on every request. */
export async function currentEmployee(): Promise<CoViewer | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = await db.query.coSessions.findFirst({ where: and(eq(coSessions.tokenHash, hashToken(token)), isNull(coSessions.endedAt)) });
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() < now || s.lastSeenAt.getTime() < now - IDLE_MINUTES * 60_000) {
    await db.update(coSessions).set({ endedAt: new Date(), endedReason: "expired" }).where(eq(coSessions.id, s.id));
    return null;
  }
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, s.employeeId) });
  if (!e || accessProblem(e)) {
    await db.update(coSessions).set({ endedAt: new Date(), endedReason: "revoked" }).where(eq(coSessions.id, s.id));
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 60_000) {
    await db.batch([
      db.update(coSessions).set({ lastSeenAt: new Date() }).where(eq(coSessions.id, s.id)),
      db.update(coEmployees).set({ lastActiveAt: new Date() }).where(eq(coEmployees.id, e.id)),
    ]);
  }
  const campaign = e.campaignId ? (await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, e.campaignId) })) ?? null : null;
  return { employee: e, sessionId: s.id, campaign };
}

export async function requireEmployee() {
  const v = await currentEmployee();
  if (!v) redirect("/campaign-outreach");
  return v;
}

export async function signOutEmployee() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.update(coSessions).set({ endedAt: new Date(), endedReason: "logout" }).where(and(eq(coSessions.tokenHash, hashToken(token)), isNull(coSessions.endedAt)));
  jar.delete(COOKIE);
}

/** Admin: end every open session for a caller. */
export async function endSessions(employeeId: string, reason: string) {
  const r = await db.update(coSessions).set({ endedAt: new Date(), endedReason: reason }).where(and(eq(coSessions.employeeId, employeeId), isNull(coSessions.endedAt))).returning({ id: coSessions.id });
  return r.length;
}
