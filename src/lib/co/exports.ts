import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { bizWhere, repCond, performance, cityReport, type Filters } from "./admin";
import { OUTCOMES, PARTICIPATION, VERIFY, PLACEMENT, PROMO_ANSWER, PROMO_STATUS, DELIVERY, REMOVAL, POSITIONS, TRIAL, EMP_STATUS } from "./constants";

/** Every CSV the admin can download. Each respects the page's filters (campaign, employee, city, ZIP, county, dates…). */
export const EXPORTS: Record<string, string> = {
  directory: "Complete business directory", original: "Original imported records", corrected: "Corrected business records",
  unassigned: "Unassigned businesses", employee: "One employee's assignments", trial: "First-day trial assignments", completed: "Completed assignments",
  calls: "Call logs", history: "Conversation history", followups: "Pending follow-ups", overdue: "Overdue follow-ups",
  participants: "Confirmed participants", declined: "Declined businesses", dnc: "Do-not-contact businesses",
  promotions: "Promotional permissions", listings: "Approved promotional listings", performance: "Employee performance",
  cities: "City-level campaign results", deliveries: "Material delivery list", removals: "Material removal list",
};

type Out = { header: string[]; rows: (string | number | null | undefined)[][] };
const d = (v: unknown) => (v ? new Date(String(v)).toLocaleString("en-US", { timeZone: "America/Chicago" }) : "");
const BIZ_HEAD = ["Business ID", "Business name", "Category", "Street address", "Suite", "City", "State", "ZIP", "County", "Phone", "Alternative phone", "Owner", "Contact person", "Email", "Website", "Instagram", "Facebook", "Store hours", "Assigned employee", "Participation", "Last outcome", "Call attempts (employee-reported)", "Last call", "Address verification", "Do not contact", "Closed", "Notes"];
type Row = Record<string, unknown>;
const bizRow = (r: Row) => [r.business_id, r.name, r.category, r.street, r.suite, r.city, r.state, r.zip, r.county, r.phone, r.alt_phone, r.owner_name, r.contact_person, r.email, r.website, r.instagram, r.facebook, r.store_hours,
  r.emp, PARTICIPATION[String(r.participation)] ?? r.participation, OUTCOMES[String(r.last_outcome)] ?? r.last_outcome, r.attempts, d(r.last_call_at), VERIFY[String(r.verify_status)] ?? r.verify_status, r.do_not_contact ? "Yes" : "", r.closed ?? "", r.notes] as (string | number | null)[];
const EMP = sql`(select e.employee_no || ' ' || e.first_name || ' ' || e.last_name from co_employees e where e.id = b.assigned_to)`;

async function biz(campaignId: string, f: Filters, extra: ReturnType<typeof sql>) {
  return (await db.execute(sql`select b.*, ${EMP} emp from co_businesses b where ${bizWhere(campaignId, f)} ${extra} order by b.county nulls last, b.city nulls last, b.name`)).rows as Row[];
}

export async function buildExport(type: string, campaignId: string, f: Filters, opts: { trialLimit: number }): Promise<Out | null> {
  switch (type) {
    case "directory": case "unassigned": case "completed": case "declined": case "dnc": case "employee": {
      const extra = { directory: sql``, unassigned: sql`and b.assigned_to is null`, completed: sql`and b.assigned_to is not null and exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = b.assigned_to)`,
        declined: sql`and b.participation = 'declined'`, dnc: sql`and b.do_not_contact`, employee: sql`and b.assigned_to is not null` }[type];
      return { header: BIZ_HEAD, rows: (await biz(campaignId, f, extra)).map(bizRow) };
    }
    case "trial": {
      const rows = (await db.execute(sql`select b.*, ${EMP} emp from co_businesses b where ${bizWhere(campaignId, f)} and b.assigned_to is not null
        and b.assign_seq <= ${opts.trialLimit} order by b.assigned_to, b.assign_seq`)).rows as Row[];
      return { header: BIZ_HEAD, rows: rows.map(bizRow) };
    }
    case "original": {
      const rows = await biz(campaignId, f, sql``);
      const keys = [...new Set(rows.flatMap((r) => Object.keys((r.original as Record<string, string>) ?? {})))];
      return { header: ["Business ID (Nearest)", ...keys], rows: rows.map((r) => [r.business_id as string, ...keys.map((k) => ((r.original as Record<string, string>) ?? {})[k] ?? "")]) };
    }
    case "corrected": {
      const rows = (await db.execute(sql`select b.business_id, b.name, c.kind, c.before, c.after, c.reason, c.status, c.created_at,
        (select e.employee_no from co_employees e where e.id = c.employee_id) emp
        from co_corrections c join co_businesses b on b.id = c.business_id where ${bizWhere(campaignId, f)} order by c.created_at`)).rows as Row[];
      const s = (o: unknown) => Object.entries((o as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${v ?? ""}`).join("; ");
      return { header: ["Business ID", "Business name", "Change", "Before", "After", "Reason", "Review status", "By employee", "When"], rows: rows.map((r) => [r.business_id, r.name, r.kind, s(r.before), s(r.after), r.reason, r.status, r.emp, d(r.created_at)] as string[]) };
    }
    case "calls": case "history": {
      const rows = (await db.execute(sql`select r.*, b.business_id bid, b.name bname from co_call_reports r join co_businesses b on b.id = r.business_id
        where ${bizWhere(campaignId, f)} ${repCond(f)} order by ${type === "history" ? sql`b.name, r.submitted_at` : sql`r.submitted_at desc`}`)).rows as Row[];
      const snap = (r: Row, k: string) => ((r.snapshot as Record<string, string>) ?? {})[k] ?? "";
      return {
        header: ["Report ID", "Business ID", "Business name", "Phone", "Street address", "Suite", "City", "State", "ZIP", "Employee", "Call date/time (Central)", "Submitted", "Location verification", "Store hours", "Contact", "Position", "Outcome", "Material placement", "Placement details", "Promotional permission", "Conversation notes", "Follow-up", "Callback (Central)", "Call duration (employee-reported, min)", "Script version"],
        rows: rows.map((r) => [r.report_no, r.bid, r.bname, snap(r, "phone"), snap(r, "street"), snap(r, "suite"), snap(r, "city"), snap(r, "state"), snap(r, "zip"), r.employee_name, d(r.called_at), d(r.submitted_at),
          VERIFY[String(r.verify_status)], r.store_hours, r.contact_name, POSITIONS[String(r.contact_position)] ?? "", OUTCOMES[String(r.outcome)], PLACEMENT[String(r.placement)],
          Object.entries((r.placement_details as Record<string, string>) ?? {}).map(([k, v]) => `${k}: ${v}`).join("; "), PROMO_ANSWER[String(r.promo)], r.notes, r.follow_up ? "Yes" : "No", d(r.callback_at), r.duration_min,
          r.script_version_id ? "published" : ""] as (string | number | null)[]),
      };
    }
    case "followups": case "overdue": {
      const rows = (await db.execute(sql`select fu.*, b.business_id bid, b.name, b.city, b.zip, (select e.employee_no || ' ' || e.first_name from co_employees e where e.id = fu.employee_id) emp
        from co_follow_ups fu join co_businesses b on b.id = fu.business_id where ${bizWhere(campaignId, f)} and fu.status = 'scheduled' ${type === "overdue" ? sql`and fu.due_at < now()` : sql``} order by fu.due_at`)).rows as Row[];
      return { header: ["Business ID", "Business", "City", "ZIP", "Due (Central)", "Reason", "Contact", "Phone", "Priority", "Employee", "Status"], rows: rows.map((r) => [r.bid, r.name, r.city, r.zip, d(r.due_at), r.reason, r.contact, r.phone, r.priority, r.emp, new Date(String(r.due_at)).getTime() < Date.now() ? "Overdue" : "Scheduled"] as string[]) };
    }
    case "participants": {
      const rows = (await db.execute(sql`select b.*, ${EMP} emp, d.status dstatus, d.removal_status, p.status pstatus,
        (select r.placement_details from co_call_reports r where r.id = b.confirmed_report_id) pdet
        from co_businesses b left join co_deliveries d on d.business_id = b.id left join co_promotions p on p.business_id = b.id
        where ${bizWhere(campaignId, f)} and b.participation = 'confirmed' order by b.county, b.city, b.name`)).rows as Row[];
      return { header: ["Business ID", "Business", "Street address", "Suite", "City", "State", "ZIP", "County", "Phone", "Owner / authorized contact", "Alternative phone", "Email", "Employee", "Confirmed", "Confirmation notes", "Preferred placement", "Delivery instructions", "Promotional permission", "Website", "Instagram", "Facebook", "Delivery status", "Removal status"],
        rows: rows.map((r) => { const p = (r.pdet as Record<string, string>) ?? {}; return [r.business_id, r.name, r.street, r.suite, r.city, r.state, r.zip, r.county, r.phone, r.owner_name || r.contact_person, r.alt_phone, r.email, r.emp, d(r.confirmed_at), r.confirmation_notes, [p.spot, p.otherSpot].filter(Boolean).join(" — "), p.instructions, PROMO_STATUS[String(r.pstatus)] ?? "", r.website, r.instagram, r.facebook, DELIVERY[String(r.dstatus)] ?? "", REMOVAL[String(r.removal_status)] ?? ""] as string[]; }) };
    }
    case "promotions": case "listings": {
      const rows = (await db.execute(sql`select p.*, b.business_id bid from co_promotions p join co_businesses b on b.id = p.business_id where ${bizWhere(campaignId, f)}
        ${type === "listings" ? sql`and p.status in ('approved','published')` : sql``} order by p.updated_at desc`)).rows as Row[];
      return { header: ["Business ID", "Status", "Authorized by", "Position", "Permission date", "Public name", "Street address", "Suite", "City", "State", "ZIP", "Phone", "Website", "Instagram", "Facebook", "Description", "Logo OK", "Storefront photos OK", "Interior photos OK", "Business-provided photos OK"],
        rows: rows.map((r) => [r.bid, PROMO_STATUS[String(r.status)], r.rep_name, r.rep_position, r.permission_date, r.public_name, r.street, r.suite, r.city, r.state, r.zip, r.phone, r.website, r.instagram, r.facebook, r.description, r.logo_ok ? "Yes" : "No", r.storefront_ok ? "Yes" : "No", r.interior_ok ? "Yes" : "No", r.provided_photos_ok ? "Yes" : "No"] as string[]) };
    }
    case "deliveries": case "removals": {
      const rows = (await db.execute(sql`select d.*, b.business_id bid, b.name, b.street, b.suite, b.city, b.state, b.zip, b.county, b.phone, coalesce(b.owner_name, b.contact_person) contact,
        (select r.placement_details from co_call_reports r where r.id = b.confirmed_report_id) pdet
        from co_deliveries d join co_businesses b on b.id = d.business_id where ${bizWhere(campaignId, f)}
        ${type === "deliveries" ? sql`and d.status in ('awaiting','scheduled','ready','rescheduled','unsuccessful')` : sql`and d.removal_status in ('required','scheduled','unsuccessful')`}
        order by b.county, b.city, b.zip, b.name`)).rows as Row[];
      return { header: ["Business ID", "Business", "Street address", "Suite", "City", "State", "ZIP", "County", "Phone", "Authorized contact", "Placement preference", "Delivery instructions", "Scheduled date", "Scheduled time", "Delivery person", "Delivery status", "Removal status", "Removal instructions", "Notes"],
        rows: rows.map((r) => { const p = (r.pdet as Record<string, string>) ?? {}; return [r.bid, r.name, r.street, r.suite, r.city, r.state, r.zip, r.county, r.phone, r.contact, [p.spot, p.otherSpot].filter(Boolean).join(" — "), p.instructions, r.scheduled_date, r.scheduled_time, r.assigned_to, DELIVERY[String(r.status)], REMOVAL[String(r.removal_status)], r.removal_instructions, r.notes] as string[]; }) };
    }
    case "performance": {
      const p = await performance(campaignId, f);
      return { header: ["Employee ID", "Name", "Assigned cities", "Trial", "Status", "Assigned", "Unique attempted", "Call attempts (employee-reported)", "Completed", "Remaining", "Decision-makers", "Interested", "Confirmed", "Declined", "Follow-ups scheduled", "Follow-ups completed", "Overdue", "Promotional permissions", "Completion % (completed ÷ assigned)", "Decision-maker % (÷ unique attempted)", "Confirmation % (÷ unique attempted)", "Follow-up % (completed ÷ scheduled)", "First login", "Last activity"],
        rows: p.map((x) => [x.e.employeeNo, `${x.e.firstName} ${x.e.lastName}`, x.e.cities.join("; "), TRIAL[x.e.trialStatus], EMP_STATUS[x.e.status], x.assigned, x.attempted, x.attempts, x.completed, x.remaining, x.decisionMakers, x.interested, x.confirmed, x.declined, x.followUpsScheduled, x.followUpsCompleted, x.followUpsOverdue, x.promos, x.rates.completion, x.rates.decisionMaker, x.rates.confirmation, x.rates.followUp, d(x.e.firstLoginAt), d(x.e.lastActiveAt)]) };
    }
    case "cities": {
      const c = await cityReport(campaignId, f);
      return { header: ["City", "County", "Businesses", "Assigned", "Contacted", "Interested", "Confirmed", "Declined", "Pending follow-ups"], rows: c.map((x) => [x.city, x.county, x.total, x.assigned, x.contacted, x.interested, x.confirmed, x.declined, x.followUps]) };
    }
  }
  return null;
}

export function toCsv(o: Out) {
  const esc = (v: unknown) => { let s = v == null ? "" : String(v); if (/^[=+@\t]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + [o.header, ...o.rows].map((r) => r.map(esc).join(",")).join("\r\n");
}
