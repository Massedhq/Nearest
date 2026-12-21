import "server-only";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, coBusinesses, coEmployees, coFollowUps, coCampaigns } from "@/db";
import { placesCond, placesForClaims } from "@/lib/co/areas";

/**
 * Assignments: a business belongs to at most ONE caller (co_businesses.assigned_to); every hand-out is a single
 * UPDATE … WHERE assigned_to IS NULL, so two callers can never get the same business. New hand-outs skip
 * confirmed participants, do-not-contact, permanently closed and no-phone records, and keep cities together
 * (ordered county → city → ZIP → name). Nothing is released automatically — an admin always does it.
 */
const ELIGIBLE = sql`b.assigned_to is null and b.phone is not null and b.participation <> 'confirmed' and not b.do_not_contact and b.closed is distinct from 'permanent'`;

export type Area = { city?: string; zip?: string; county?: string; cities?: string[]; places?: string[]; exclude?: string[] };
function areaCond(a: Area): SQL {
  const p: SQL[] = [sql``];
  if (a.city) p.push(sql`and lower(b.city) = lower(${a.city})`);
  if (a.zip) p.push(sql`and b.zip = ${a.zip}`);
  if (a.county) p.push(sql`and lower(b.county) = lower(${a.county})`);
  if (a.cities?.length) p.push(sql`and lower(b.city) in (${sql.join(a.cities.map((c) => sql`${c.toLowerCase()}`), sql`, `)})`);
  if (a.places) p.push(sql`and ${placesCond(a.places)}`);
  if (a.exclude?.length) p.push(sql`and not ${placesCond(a.exclude)}`);
  return sql.join(p, sql` `);
}

export async function eligibleCount(campaignId: string, a: Area = {}) {
  const r = (await db.execute(sql`select count(*)::int n from co_businesses b where b.campaign_id = ${campaignId} and ${ELIGIBLE} ${areaCond(a)}`)).rows[0] as { n: number };
  return Number(r.n);
}

/** Places that are other active employees' saved areas in this campaign. */
export async function othersAreas(campaignId: string, employeeId: string) {
  const others = await db.select({ cities: coEmployees.cities }).from(coEmployees)
    .where(and(eq(coEmployees.status, "active"), eq(coEmployees.campaignId, campaignId), sql`${coEmployees.id} <> ${employeeId}`));
  const out = new Set<string>();
  for (const o of others) for (const p of await placesForClaims(campaignId, o.cities)) out.add(p);
  return [...out];
}

/** How many more this caller can get today under the campaign's daily limit (Infinity = no limit). */
async function roomToday(employeeId: string, campaignId: string) {
  const c = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, campaignId), columns: { dailyLimit: true } });
  if (!c?.dailyLimit) return Infinity;
  const r = (await db.execute(sql`select count(*)::int n from co_businesses where assigned_to = ${employeeId}
    and assigned_at >= (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago')`)).rows[0] as { n: number };
  return Math.max(0, c.dailyLimit - Number(r.n));
}

/** Give a caller up to `count` more businesses (optionally from one area). Returns how many they actually got. */
export async function assignTo(campaignId: string, employeeId: string, count: number, area: Area = {}, opts: { share?: boolean; noLimit?: boolean } = {}) {
  const want = Math.min(Math.max(0, Math.floor(count)), opts.noLimit ? Infinity : await roomToday(employeeId, campaignId));
  if (!want) return 0;
  // Never hand out a place that's another active employee's saved area (owner, 2026-12-21) unless the admin chose to share it.
  const a: Area = opts.share ? area : { ...area, exclude: [...(area.exclude ?? []), ...await othersAreas(campaignId, employeeId)] };
  const r = await db.execute(sql`with pick as (
      select b.id from co_businesses b where b.campaign_id = ${campaignId} and ${ELIGIBLE} ${areaCond(a)}
      order by b.county nulls last, b.city nulls last, b.zip nulls last, b.name limit ${want} for update skip locked),
    numbered as (select id, row_number() over () rn from pick),
    mx as (select coalesce(max(assign_seq), 0) m from co_businesses where assigned_to = ${employeeId})
    update co_businesses c set assigned_to = ${employeeId}, assigned_at = now(), assign_seq = mx.m + numbered.rn, updated_at = now()
    from numbered, mx where c.id = numbered.id and c.assigned_to is null returning c.id`);
  return r.rows.length;
}

/** The area an employee's saved areas (places + whole regions) cover, or undefined when they have none. */
export async function claimArea(campaignId: string, saved: string[]): Promise<Area | undefined> {
  const places = await placesForClaims(campaignId, saved);
  return saved.length ? { places } : undefined;
}

/**
 * Saved areas fill themselves (owner, 2026-12-21: "it should automatically update when assigned"). Every ready
 * business in an employee's saved areas (regions + cities) is handed to them — no trial or daily limit, because the
 * owner chose that area for them. Runs when areas are saved, whenever their list/sheet opens, and in the cron sweep,
 * so new businesses imported later show up too. Never takes another employee's businesses or another employee's area.
 */
export async function fillSavedAreas(employeeId: string): Promise<number> {
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, employeeId) });
  if (!e || e.status !== "active" || !e.campaignId || !e.cities?.length) return 0;
  const c = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, e.campaignId), columns: { status: true } });
  if (!c || c.status === "completed" || c.status === "archived") return 0;
  const area = await claimArea(e.campaignId, e.cities);
  if (!area?.places?.length) return 0;
  return assignTo(e.campaignId, e.id, 100000, area, { noLimit: true });
}

/** Cron: top up every active employee with saved areas. */
export async function fillAllSavedAreas(): Promise<number> {
  const emps = await db.select({ id: coEmployees.id }).from(coEmployees).where(eq(coEmployees.status, "active"));
  let n = 0;
  for (const e of emps) n += await fillSavedAreas(e.id);
  return n;
}

/**
 * Split the directory between callers. perEach = how many each gets (trial = the trial limit); null = everything
 * eligible, split as evenly as possible. Contiguous blocks keep each caller's cities together.
 * useCities = each caller first gets businesses in their own assigned cities.
 */
export async function divideEvenly(campaignId: string, employeeIds: string[], perEach: number | null, useCities: boolean) {
  const emps = await db.select().from(coEmployees).where(inArray(coEmployees.id, employeeIds));
  const result: Record<string, number> = {};
  if (useCities) {
    for (const e of emps) {
      const places = await placesForClaims(campaignId, e.cities);
      if (places.length) result[e.id] = await assignTo(campaignId, e.id, perEach ?? 100000, { places });
    }
  }
  const left = await eligibleCount(campaignId);
  const need = emps.map((e) => ({ e, n: perEach === null ? Math.ceil(left / emps.length) : Math.max(0, perEach - (result[e.id] ?? 0)) }));
  for (const { e, n } of need) result[e.id] = (result[e.id] ?? 0) + await assignTo(campaignId, e.id, n);
  return result;
}

/** Move a caller's businesses that have no report from them yet to another caller (or back to unassigned). Follow-ups go along. */
export async function reassignIncomplete(fromId: string, toId: string | null) {
  const rows = (await db.execute(sql`select b.id from co_businesses b where b.assigned_to = ${fromId}
    and not exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = ${fromId}) order by b.assign_seq`)).rows as { id: string }[];
  return moveBusinesses(rows.map((r) => r.id), toId);
}

/** Move these businesses to a caller (end of their list) or unassign them. Open follow-ups move with the business. */
export async function moveBusinesses(ids: string[], toId: string | null) {
  if (!ids.length) return 0;
  if (toId === null) {
    await db.update(coBusinesses).set({ assignedTo: null, assignedAt: null, assignSeq: null, updatedAt: new Date() }).where(inArray(coBusinesses.id, ids));
  } else {
    await db.execute(sql`with mx as (select coalesce(max(assign_seq), 0) m from co_businesses where assigned_to = ${toId}),
      numbered as (select id, row_number() over (order by assign_seq nulls last, name) rn from co_businesses where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}))
      update co_businesses c set assigned_to = ${toId}, assigned_at = now(), assign_seq = mx.m + numbered.rn, updated_at = now() from numbered, mx where c.id = numbered.id`);
  }
  await db.update(coFollowUps).set({ employeeId: toId }).where(and(inArray(coFollowUps.businessId, ids), eq(coFollowUps.status, "scheduled")));
  return ids.length;
}
