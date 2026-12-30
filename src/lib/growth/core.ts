import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, platformSettings, growthPartners, growthStates, growthDocs, growthSignatures, growthNotices, type User } from "@/db";
import { cleanRules, type Rules, DEFAULT_RULES } from "./rules";
import { DEFAULT_DOCS, DOCS_VERSION, DOC_ORDER, ADDENDA } from "./docs-default";

export const RULES_KEY = "growth.rules";
export type Partner = typeof growthPartners.$inferSelect;
export type Doc = typeof growthDocs.$inferSelect;

/** Statuses that hold one of the state's founding spots. */
export const HOLDS_SPOT = ["approved", "active", "suspended"];

export async function getRules(): Promise<Rules> {
  const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, RULES_KEY) });
  return r ? cleanRules(r.value) : DEFAULT_RULES;
}
export async function saveRules(rules: Rules, userId: string) {
  const v = cleanRules(rules);
  await db.insert(platformSettings).values({ key: RULES_KEY, value: v, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: v, updatedBy: userId, updatedAt: new Date() } });
  return v;
}

export const normEmail = (e: string) => e.trim().toLowerCase();
export const normPhone = (p: string) => { const d = p.replace(/\D/g, ""); return d.length === 11 && d.startsWith("1") ? d.slice(1) : d; };
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(24).toString("hex");

/** Seeds Texas (100) and the first version of every agreement. Safe to call on every page load. */
export async function ensureGrowth() {
  await db.insert(growthStates).values({ state: "TX", capacity: 100, open: true }).onConflictDoNothing();
  const have = await db.select({ key: growthDocs.key }).from(growthDocs);
  const keys = new Set(have.map((h) => h.key));
  const missing = DEFAULT_DOCS.filter((d) => !keys.has(d.key));
  if (missing.length) {
    await db.insert(growthDocs).values(missing.map((d) => ({
      key: d.key, version: DOCS_VERSION, title: d.title, body: d.body, required: d.required, material: true, status: "published", publishedAt: new Date(),
    }))).onConflictDoNothing();
  }
}

export async function partnerForUser(userId: string | null | undefined) {
  if (!userId) return null;
  return (await db.query.growthPartners.findFirst({ where: eq(growthPartners.userId, userId) })) ?? null;
}
export async function partnerByCode(code: string | null | undefined) {
  const c = (code ?? "").toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(c)) return null;
  return (await db.query.growthPartners.findFirst({ where: eq(growthPartners.code, c) })) ?? null;
}

/** 6 letters/digits without look-alikes (no 0/O, 1/I). */
export async function newCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 20; i++) {
    const b = randomBytes(6);
    const c = Array.from(b, (x) => A[x % A.length]).join("");
    if (!(await partnerByCode(c))) return c;
  }
  throw new Error("Couldn't make a link code.");
}

export async function stateRow(state: string) {
  return (await db.query.growthStates.findFirst({ where: eq(growthStates.state, state.toUpperCase()) })) ?? null;
}

/** Spots for a state: capacity, how many approved partners hold one, how many are left. */
export async function capacityFor(state: string) {
  const s = await stateRow(state);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(growthPartners)
    .where(and(eq(growthPartners.state, state.toUpperCase()), inArray(growthPartners.status, HOLDS_SPOT)));
  const capacity = s?.capacity ?? 0;
  return { authorized: Boolean(s), open: Boolean(s?.open), capacity, taken: n, left: Math.max(0, capacity - n) };
}

export async function allStates() {
  const rows = await db.select().from(growthStates).orderBy(growthStates.state);
  const counts = await db.select({ state: growthPartners.state, status: growthPartners.status, n: sql<number>`count(*)::int` }).from(growthPartners).groupBy(growthPartners.state, growthPartners.status);
  return rows.map((r) => {
    const c = (st: string[]) => counts.filter((x) => x.state === r.state && st.includes(x.status)).reduce((a, x) => a + x.n, 0);
    const taken = c(HOLDS_SPOT);
    return { ...r, taken, left: Math.max(0, r.capacity - taken), pending: c(["pending"]), waitlisted: c(["waitlisted"]) };
  });
}

// ─── Agreements ───

/** Every published version, newest first per key. */
export async function publishedDocs() {
  return db.select().from(growthDocs).where(eq(growthDocs.status, "published")).orderBy(growthDocs.key, desc(growthDocs.publishedAt));
}
const orderOf = (k: string) => { const i = [...DOC_ORDER, ...ADDENDA].indexOf(k); return i < 0 ? 99 : i; };

/** The current version of each agreement, in display order. */
export async function currentDocs() {
  const all = await publishedDocs();
  const seen = new Map<string, Doc>();
  for (const d of all) if (!seen.has(d.key)) seen.set(d.key, d);
  return [...seen.values()].sort((a, b) => orderOf(a.key) - orderOf(b.key));
}

/**
 * Which required agreements this partner still has to sign. A key is satisfied by a signature on its newest version, or
 * on any version published at or after the newest MATERIAL version (a non-material update never asks for a new signature).
 */
export async function docsToSign(partnerId: string) {
  const all = await publishedDocs();
  const sigs = await db.select({ docId: growthSignatures.docId }).from(growthSignatures).where(eq(growthSignatures.partnerId, partnerId));
  const signed = new Set(sigs.map((s) => s.docId));
  const byKey = new Map<string, Doc[]>();
  for (const d of all) byKey.set(d.key, [...(byKey.get(d.key) ?? []), d]);
  const need: Doc[] = [];
  for (const [key, versions] of byKey) {
    const newest = versions[0];
    if (!newest.required || ADDENDA.includes(key)) continue;
    const lastMaterial = versions.find((v) => v.material) ?? versions[versions.length - 1];
    const ok = versions.some((v) => signed.has(v.id) && (v.publishedAt?.getTime() ?? 0) >= (lastMaterial.publishedAt?.getTime() ?? 0));
    if (!ok) need.push(newest);
  }
  return need.sort((a, b) => orderOf(a.key) - orderOf(b.key));
}

/** Links credit new accounts only while the partner is active and has signed every current required agreement. */
export async function linksOn(p: Partner | null) {
  if (!p || p.status !== "active" || !p.code) return false;
  return (await docsToSign(p.id)).length === 0;
}

// ─── Notices (dashboard + email) ───

export async function notifyPartner(p: Pick<Partner, "id" | "email" | "displayName">, n: { ref: string; title: string; body?: string; href?: string; email?: boolean }) {
  const [row] = await db.insert(growthNotices).values({ partnerId: p.id, ref: n.ref.slice(0, 120), title: n.title, body: n.body ?? "", href: n.href ?? "/growth/dashboard" })
    .onConflictDoNothing().returning({ id: growthNotices.id });
  if (row && n.email !== false) {
    try {
      const { sendEmail } = await import("@/lib/email");
      const base = process.env.APP_URL || "https://www.usenearest.com";
      await sendEmail({ to: p.email, subject: n.title, eyebrow: "Nearest Growth Partners", heading: n.title, lines: [`Hi ${p.displayName},`, ...(n.body ? n.body.split("\n") : [])], button: { label: "Open my dashboard", url: `${base}${n.href ?? "/growth/dashboard"}` } });
    } catch (e) { console.error("growth email", e); }
  }
  return Boolean(row);
}

export function ageOf(dob: string) {
  const d = new Date(`${dob}T12:00:00Z`);
  const now = new Date();
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) a--;
  return a;
}

export const isGrowthStaff = (u: User | null | undefined) => u?.accountType === "staff";

/** A partner's three permanent links. */
export async function linksFor(code: string) {
  const { SITE_URL } = await import("@/lib/public/site");
  return { p: `${SITE_URL}/grow/p/${code}`, c: `${SITE_URL}/grow/c/${code}`, i: `${SITE_URL}/grow/i/${code}` };
}

/** Approve in ONE statement: only while the partner's state is open and has a founding spot left. */
export async function tryApprove(partnerId: string, adminId: string, state: string, code: string) {
  const r = await db.execute(sql`update growth_partners set status = 'approved', approved_at = now(), approved_by = ${adminId}, code = ${code}, status_note = null, updated_at = now()
    where id = ${partnerId} and status in ('pending','waitlisted','declined')
      and (select count(*) from growth_partners x where x.state = ${state} and x.status in ('approved','active','suspended'))
          < coalesce((select capacity from growth_states s where s.state = ${state} and s.open), 0)
    returning id`);
  return r.rows.length > 0;
}
