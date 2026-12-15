import "server-only";
import { asc, eq, sql, type SQL } from "drizzle-orm";
import { db, coCampaigns, coEmployees } from "@/db";
import { ensureGranted } from "./seed";

/** Admin side of the Campaign Outreach CRM: the chosen campaign, shared filters, the dashboard and the reports. */

export async function campaignsList() {
  await ensureGranted();
  return db.select().from(coCampaigns).orderBy(asc(coCampaigns.createdAt));
}

/** ?c=<id>, else the first active campaign, else the first one that isn't archived. */
export async function currentCampaign(c?: string) {
  const all = await campaignsList();
  return all.find((x) => x.id === c) ?? all.find((x) => x.status === "active") ?? all.find((x) => x.status !== "archived") ?? all[0];
}

export type Filters = { employee?: string; city?: string; zip?: string; county?: string; from?: string; to?: string; outcome?: string; participation?: string; promo?: string; delivery?: string };
export const FILTER_KEYS: (keyof Filters)[] = ["employee", "city", "zip", "county", "from", "to", "outcome", "participation", "promo", "delivery"];

export function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const o: Filters = {};
  for (const k of FILTER_KEYS) { const v = sp[k]; const s = Array.isArray(v) ? v[0] : v; if (s && s.length < 80) o[k] = s; }
  if (o.from && !/^\d{4}-\d{2}-\d{2}$/.test(o.from)) delete o.from;
  if (o.to && !/^\d{4}-\d{2}-\d{2}$/.test(o.to)) delete o.to;
  return o;
}
export const filterQuery = (f: Filters, extra: Record<string, string> = {}) => new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), ...extra }).toString();

/** Conditions on co_businesses (b). Date range / outcome filter "has a report like that in the range". */
export function bizWhere(campaignId: string, f: Filters): SQL {
  const parts: SQL[] = [sql`b.campaign_id = ${campaignId}`];
  if (f.employee === "none") parts.push(sql`b.assigned_to is null`);
  else if (f.employee) parts.push(sql`b.assigned_to = ${f.employee}`);
  if (f.city) parts.push(sql`lower(b.city) = lower(${f.city})`);
  if (f.zip) parts.push(sql`b.zip = ${f.zip}`);
  if (f.county) parts.push(sql`lower(b.county) = lower(${f.county})`);
  if (f.participation) parts.push(sql`b.participation = ${f.participation}`);
  if (f.promo) parts.push(sql`exists (select 1 from co_promotions p where p.business_id = b.id and p.status = ${f.promo})`);
  if (f.delivery) parts.push(sql`exists (select 1 from co_deliveries d where d.business_id = b.id and d.status = ${f.delivery})`);
  if (f.from || f.to || f.outcome) parts.push(sql`exists (select 1 from co_call_reports r where r.business_id = b.id ${repCond(f)})`);
  return sql.join(parts, sql` and `);
}
/** Extra conditions on co_call_reports (r) — "and …". */
export function repCond(f: Filters): SQL {
  const p: SQL[] = [sql``];
  if (f.from) p.push(sql`and r.submitted_at >= (${f.from}::date)::timestamp at time zone 'America/Chicago'`);
  if (f.to) p.push(sql`and r.submitted_at < ((${f.to}::date + 1)::timestamp at time zone 'America/Chicago')`);
  if (f.outcome) p.push(sql`and r.outcome = ${f.outcome}`);
  if (f.employee && f.employee !== "none") p.push(sql`and r.employee_id = ${f.employee}`);
  return sql.join(p, sql` `);
}

const n = (v: unknown) => Number(v ?? 0);

export async function overview(campaignId: string, f: Filters) {
  const w = bizWhere(campaignId, f); const rc = repCond(f);
  const r = (await db.execute(sql`select
      count(*) total,
      count(*) filter (where b.phone is not null) valid,
      count(*) filter (where b.assigned_to is null and b.phone is not null and b.participation <> 'confirmed' and not b.do_not_contact and b.closed is distinct from 'permanent') unassigned,
      count(*) filter (where b.assigned_to is not null) assigned,
      count(*) filter (where exists (select 1 from co_call_reports r where r.business_id = b.id and r.outcome <> 'not_contacted' ${rc})) contacted,
      count(*) filter (where b.assigned_to is not null and not exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = b.assigned_to)) remaining,
      count(*) filter (where exists (select 1 from co_call_reports r where r.business_id = b.id and (r.contact_position in ('owner','authorized') or r.outcome in ('spoke_owner','confirmed')) ${rc})) decision_makers,
      count(*) filter (where b.participation = 'interested') interested,
      count(*) filter (where b.participation = 'confirmed') confirmed,
      count(*) filter (where b.participation = 'declined') declined,
      count(*) filter (where b.do_not_contact) dnc,
      count(*) filter (where b.closed = 'permanent') closed
    from co_businesses b where ${w}`)).rows[0] as Record<string, unknown>;
  const a = (await db.execute(sql`select count(*) attempts from co_call_reports r join co_businesses b on b.id = r.business_id where ${w} and r.outcome <> 'not_contacted' ${rc}`)).rows[0] as Record<string, unknown>;
  const fu = (await db.execute(sql`select count(*) filter (where fu.status = 'scheduled') pending, count(*) filter (where fu.status = 'scheduled' and fu.due_at < now()) overdue
    from co_follow_ups fu join co_businesses b on b.id = fu.business_id where ${w}`)).rows[0] as Record<string, unknown>;
  const pr = (await db.execute(sql`select count(*) filter (where p.status in ('granted','review','approved','published')) granted, count(*) filter (where p.status = 'review') review
    from co_promotions p join co_businesses b on b.id = p.business_id where ${w}`)).rows[0] as Record<string, unknown>;
  const dv = (await db.execute(sql`select count(*) filter (where d.status in ('awaiting','scheduled','ready','rescheduled','unsuccessful')) awaiting,
      count(*) filter (where d.status in ('delivered','placement_confirmed')) delivered, count(*) filter (where d.removal_status = 'removed') removed
    from co_deliveries d join co_businesses b on b.id = d.business_id where ${w}`)).rows[0] as Record<string, unknown>;
  const corr = (await db.execute(sql`select count(*) c from co_corrections c join co_businesses b on b.id = c.business_id where ${w} and c.status = 'pending'`)).rows[0] as Record<string, unknown>;
  return {
    total: n(r.total), valid: n(r.valid), unassigned: n(r.unassigned), assigned: n(r.assigned), contacted: n(r.contacted), attempts: n(a.attempts),
    remaining: n(r.remaining), decisionMakers: n(r.decision_makers), interested: n(r.interested), confirmed: n(r.confirmed), declined: n(r.declined),
    dnc: n(r.dnc), closed: n(r.closed), pendingFollowUps: n(fu.pending), overdueFollowUps: n(fu.overdue), promoGranted: n(pr.granted), promoReview: n(pr.review),
    awaitingDelivery: n(dv.awaiting), delivered: n(dv.delivered), removed: n(dv.removed), pendingCorrections: n(corr.c),
  };
}

export async function cityReport(campaignId: string, f: Filters) {
  const w = bizWhere(campaignId, f); const rc = repCond(f);
  const rows = (await db.execute(sql`select coalesce(b.city, 'Not Available') city, max(b.county) county, count(*) total,
      count(*) filter (where b.assigned_to is not null) assigned,
      count(*) filter (where exists (select 1 from co_call_reports r where r.business_id = b.id and r.outcome <> 'not_contacted' ${rc})) contacted,
      count(*) filter (where b.participation = 'interested') interested,
      count(*) filter (where b.participation = 'confirmed') confirmed,
      count(*) filter (where b.participation = 'declined') declined,
      count(*) filter (where exists (select 1 from co_follow_ups fu where fu.business_id = b.id and fu.status = 'scheduled')) follow_ups
    from co_businesses b where ${w} group by coalesce(b.city, 'Not Available') order by 3 desc, 1`)).rows as Record<string, unknown>[];
  return rows.map((r) => ({ city: String(r.city), county: r.county ? String(r.county) : "", total: n(r.total), assigned: n(r.assigned), contacted: n(r.contacted), interested: n(r.interested), confirmed: n(r.confirmed), declined: n(r.declined), followUps: n(r.follow_ups) }));
}

/** Per-caller performance. Rates say what they divide by; 0 when the divisor is 0. */
export async function performance(campaignId: string | null, f: Filters = {}) {
  const rc = repCond({ from: f.from, to: f.to });
  const emps = await db.select().from(coEmployees).where(campaignId ? eq(coEmployees.campaignId, campaignId) : undefined).orderBy(asc(coEmployees.employeeNo));
  const out = [];
  for (const e of emps) {
    const r = (await db.execute(sql`select
        (select count(*) from co_businesses b where b.assigned_to = ${e.id}) assigned,
        (select count(distinct r.business_id) from co_call_reports r where r.employee_id = ${e.id} and r.outcome <> 'not_contacted' ${rc}) attempted,
        (select count(*) from co_call_reports r where r.employee_id = ${e.id} and r.outcome <> 'not_contacted' ${rc}) attempts,
        (select count(*) from co_businesses b where b.assigned_to = ${e.id} and exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = ${e.id})) completed,
        (select count(distinct r.business_id) from co_call_reports r where r.employee_id = ${e.id} and (r.contact_position in ('owner','authorized') or r.outcome in ('spoke_owner','confirmed')) ${rc}) decision_makers,
        (select count(distinct r.business_id) from co_call_reports r where r.employee_id = ${e.id} and r.outcome = 'interested' ${rc}) interested,
        (select count(*) from co_businesses b where b.confirmed_by = ${e.id}) confirmed,
        (select count(distinct r.business_id) from co_call_reports r where r.employee_id = ${e.id} and r.outcome = 'declined' ${rc}) declined,
        (select count(*) from co_follow_ups fu where fu.employee_id = ${e.id}) fu_scheduled,
        (select count(*) from co_follow_ups fu where fu.employee_id = ${e.id} and fu.status = 'completed') fu_completed,
        (select count(*) from co_follow_ups fu join co_businesses b on b.id = fu.business_id where b.assigned_to = ${e.id} and fu.status = 'scheduled' and fu.due_at < now()) fu_overdue,
        (select count(*) from co_follow_ups fu join co_businesses b on b.id = fu.business_id where b.assigned_to = ${e.id} and fu.status = 'scheduled') fu_pending,
        (select count(distinct r.business_id) from co_call_reports r where r.employee_id = ${e.id} and r.promo = 'granted' ${rc}) promos,
        (select max(r.submitted_at) from co_call_reports r where r.employee_id = ${e.id}) last_report
      `)).rows[0] as Record<string, unknown>;
    const assigned = n(r.assigned), completed = n(r.completed), attempted = n(r.attempted), dm = n(r.decision_makers), conf = n(r.confirmed);
    const fuS = n(r.fu_scheduled), fuC = n(r.fu_completed);
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
    out.push({
      e, assigned, completed, remaining: Math.max(0, assigned - completed), attempted, attempts: n(r.attempts), decisionMakers: dm, interested: n(r.interested),
      confirmed: conf, declined: n(r.declined), followUpsScheduled: fuS, followUpsCompleted: fuC, followUpsOverdue: n(r.fu_overdue), followUpsPending: n(r.fu_pending),
      promos: n(r.promos), lastReport: r.last_report ? new Date(String(r.last_report)) : null,
      rates: { completion: pct(completed, assigned), decisionMaker: pct(dm, attempted), confirmation: pct(conf, attempted), followUp: pct(fuC, fuS) },
    });
  }
  return out;
}

export async function employeesFor(campaignId: string) {
  return db.select().from(coEmployees).where(eq(coEmployees.campaignId, campaignId)).orderBy(asc(coEmployees.employeeNo));
}
export async function placesFor(campaignId: string) {
  const rows = (await db.execute(sql`select distinct city, zip, county from co_businesses where campaign_id = ${campaignId}`)).rows as { city: string | null; zip: string | null; county: string | null }[];
  const uniq = (k: "city" | "zip" | "county") => [...new Set(rows.map((r) => r[k]).filter((x): x is string => !!x))].sort();
  return { cities: uniq("city"), zips: uniq("zip"), counties: uniq("county") };
}
