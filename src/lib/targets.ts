import "server-only";
import { and, asc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { db, platformSettings, targetContacts } from "@/db";
import { TARGET_SEED } from "./targets-data";

export const TARGET_STATUSES: Record<string, string> = {
  new: "Not contacted",
  contacted: "Contacted",
  follow_up: "Follow up",
  meeting: "Meeting set",
  yes: "Said yes",
  not_now: "Not now",
};

/** Seed version — bump it when a research round adds rows to TARGET_SEED (only new keys are inserted). */
const SEED_MARK = "targets.seed_v1";

/** Loads the built-in research once per seed version. Existing rows (and removed ones) are never touched. */
export async function ensureTargets() {
  const claimed = await db.insert(platformSettings).values({ key: SEED_MARK, value: { rows: TARGET_SEED.length, at: new Date().toISOString() } })
    .onConflictDoNothing().returning({ key: platformSettings.key });
  if (!claimed.length) return;
  const rows = TARGET_SEED.map((r) => ({
    grp: r.g, org: r.o, dept: r.d ?? null, address: r.a ?? null, phone: r.p ?? null, email: r.e ?? null,
    person: r.n ?? null, title: r.t ?? null, source: r.s ?? null, seedKey: r.k,
  }));
  for (let i = 0; i < rows.length; i += 50) {
    await db.insert(targetContacts).values(rows.slice(i, i + 50)).onConflictDoNothing({ target: targetContacts.seedKey });
  }
}

export type TargetFilters = { g?: string; status?: string; q?: string };

export function readTargetFilters(sp: Record<string, string | string[] | undefined>): TargetFilters {
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || undefined; };
  return { g: one("g"), status: one("status"), q: one("q")?.slice(0, 80) };
}

export async function listTargets(f: TargetFilters) {
  const where = [f.status === "removed" ? eq(targetContacts.status, "removed") : ne(targetContacts.status, "removed")];
  if (f.g) where.push(eq(targetContacts.grp, f.g));
  if (f.status && f.status !== "removed" && TARGET_STATUSES[f.status]) where.push(eq(targetContacts.status, f.status));
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(targetContacts.org, like), ilike(targetContacts.person, like), ilike(targetContacts.dept, like), ilike(targetContacts.address, like))!);
  }
  return db.select().from(targetContacts).where(and(...where)).orderBy(asc(targetContacts.grp), asc(targetContacts.org));
}

export async function targetCounts() {
  const rows = await db.select({ grp: targetContacts.grp, status: targetContacts.status, n: sql<number>`count(*)::int` })
    .from(targetContacts).groupBy(targetContacts.grp, targetContacts.status);
  const byGroup: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    if (r.status === "removed") continue;
    byGroup[r.grp] = (byGroup[r.grp] ?? 0) + r.n;
    byStatus[r.status] = (byStatus[r.status] ?? 0) + r.n;
    total += r.n;
  }
  return { byGroup, byStatus, total };
}

export const TARGET_CSV_HEADER = ["Group", "Organization", "Department", "Address", "Phone", "Email", "Person in charge", "Title / other contacts", "Status", "Follow-up day", "Notes", "Source"];

export function targetCsvRow(t: typeof targetContacts.$inferSelect) {
  return [t.grp, t.org, t.dept, t.address, t.phone, t.email, t.person, t.title, TARGET_STATUSES[t.status] ?? t.status, t.nextOn, t.notes, t.source];
}
