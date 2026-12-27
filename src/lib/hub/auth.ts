import "server-only";
import { createHmac, randomBytes, randomInt, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db, hubEmployees, hubSessions, hubLoginAttempts } from "@/db";

/**
 * Nearest Hub sign-in (Counselors Outreach Corner, 2026-12-27) — the same method as Campaign Outreach, kept separate:
 * an owner-issued 10-digit access number, nothing else. Only an HMAC of the number is stored (plus an encrypted copy so
 * an owner can see and resend it). 5 wrong numbers from one network in 15 minutes locks that network for 15 minutes.
 * Sessions: a random token in an httpOnly cookie (only its SHA-256 stored), 12 hours, 2 hours idle, re-checked every request.
 */
export const CODE_LEN = 10;
export const HUB_COOKIE = "nearest_hub";
const SESSION_HOURS = 12;
const IDLE_MINUTES = 120;
const LOCK_FAILS = 5;
const LOCK_MINUTES = 15;

const secret = () => process.env.CO_CODE_SECRET || process.env.CLERK_SECRET_KEY || "nearest-hub";
const hashCode = (code: string) => createHmac("sha256", secret()).update(`hub:${code}`).digest("hex");
const encKey = () => createHash("sha256").update(`hub-enc:${secret()}`).digest();
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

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

/** A fresh access number (no other Hub employee has it). Returns the number + what to store. */
export async function newHubCode() {
  for (let i = 0; i < 20; i++) {
    let code = String(randomInt(1, 10));
    while (code.length < CODE_LEN) code += String(randomInt(0, 10));
    const clash = await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.codeHash, hashCode(code)), columns: { id: true } });
    if (!clash) return { code, codeHash: hashCode(code), codeEnc: encryptCode(code) };
  }
  throw new Error("Couldn't make a new access number. Try again.");
}

async function clientInfo() {
  const h = await headers();
  return { ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown", ua: (h.get("user-agent") ?? "").slice(0, 300) };
}

export const hubAccessProblem = (e: typeof hubEmployees.$inferSelect) =>
  e.status === "paused" ? "Your access is paused. Contact Nearest administration." : e.status !== "active" ? "Your access has ended." : null;

export async function hubSignIn(raw: string): Promise<{ error?: string }> {
  const { ip, ua } = await clientInfo();
  const [{ fails }] = await db.select({ fails: sql<number>`count(*)::int` }).from(hubLoginAttempts)
    .where(and(eq(hubLoginAttempts.ip, ip), eq(hubLoginAttempts.ok, false), gt(hubLoginAttempts.at, sql`now() - (${LOCK_MINUTES} || ' minutes')::interval`)));
  if (fails >= LOCK_FAILS) return { error: `Too many incorrect access numbers. Try again in ${LOCK_MINUTES} minutes.` };
  const code = String(raw ?? "").replace(/\D/g, "");
  const e = code.length === CODE_LEN ? await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.codeHash, hashCode(code)) }) : undefined;
  if (!e) {
    await db.insert(hubLoginAttempts).values({ ip, ok: false, reason: "wrong number" });
    const left = LOCK_FAILS - fails - 1;
    return { error: left > 0 ? `That access number isn't valid. ${left} ${left === 1 ? "try" : "tries"} left before a ${LOCK_MINUTES}-minute lock.` : `Too many incorrect access numbers. Try again in ${LOCK_MINUTES} minutes.` };
  }
  const problem = hubAccessProblem(e);
  if (problem) { await db.insert(hubLoginAttempts).values({ ip, ok: false, employeeId: e.id, reason: problem }); return { error: problem }; }
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db.batch([
    db.insert(hubSessions).values({ employeeId: e.id, tokenHash: hashToken(token), ip, userAgent: ua, expiresAt }),
    db.insert(hubLoginAttempts).values({ ip, ok: true, employeeId: e.id }),
    db.update(hubEmployees).set({ firstLoginAt: e.firstLoginAt ?? new Date(), lastActiveAt: new Date() }).where(eq(hubEmployees.id, e.id)),
  ]);
  (await cookies()).set(HUB_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", expires: expiresAt });
  return {};
}

/** The signed-in Hub employee, or null. Checks the session AND the employee's access on every request. */
export async function currentHubEmployee() {
  const token = (await cookies()).get(HUB_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = await db.query.hubSessions.findFirst({ where: and(eq(hubSessions.tokenHash, hashToken(token)), isNull(hubSessions.endedAt)) });
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() < now || s.lastSeenAt.getTime() < now - IDLE_MINUTES * 60_000) {
    await db.update(hubSessions).set({ endedAt: new Date(), endedReason: "expired" }).where(eq(hubSessions.id, s.id));
    return null;
  }
  const e = await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.id, s.employeeId) });
  if (!e || hubAccessProblem(e)) {
    await db.update(hubSessions).set({ endedAt: new Date(), endedReason: "revoked" }).where(eq(hubSessions.id, s.id));
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 60_000) {
    await db.batch([
      db.update(hubSessions).set({ lastSeenAt: new Date() }).where(eq(hubSessions.id, s.id)),
      db.update(hubEmployees).set({ lastActiveAt: new Date() }).where(eq(hubEmployees.id, e.id)),
    ]);
  }
  return e;
}

export async function hubSignOut() {
  const jar = await cookies();
  const token = jar.get(HUB_COOKIE)?.value;
  if (token) await db.update(hubSessions).set({ endedAt: new Date(), endedReason: "logout" }).where(and(eq(hubSessions.tokenHash, hashToken(token)), isNull(hubSessions.endedAt)));
  jar.delete(HUB_COOKIE);
}

export async function endHubSessions(employeeId: string, reason: string) {
  await db.update(hubSessions).set({ endedAt: new Date(), endedReason: reason }).where(and(eq(hubSessions.employeeId, employeeId), isNull(hubSessions.endedAt)));
}
