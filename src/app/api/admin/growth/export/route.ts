import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getViewer } from "@/lib/viewer";
import { isMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";

const cell = (v: unknown) => { const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); const t = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

const QUERIES: Record<string, ReturnType<typeof sql>> = {
  partners: sql`select 'GP-' || lpad(number::text, 4, '0') as partner_no, legal_first, legal_last, display_name, email, phone, city, state, zip, focus, status, level, pending_level, code, created_at, approved_at, activated_at, terminated_at, payouts_enabled from growth_partners order by number`,
  referrals: sql`select 'GP-' || lpad(p.number::text, 4, '0') as partner_no, r.id as referral_id, r.side, r.account_kind, r.rate_cents, r.level, r.status, r.created_at, r.first_paid_at, r.ends_at from growth_referrals r join growth_partners p on p.id = r.partner_id order by r.created_at`,
  commissions: sql`select 'GP-' || lpad(p.number::text, 4, '0') as partner_no, c.id, c.booking_id, c.booking_number, c.kind, c.side, c.amount_cents, c.rate_cents, c.fee_cents, c.status, c.earned_at, c.available_at, c.payout_id, c.reason from growth_commissions c join growth_partners p on p.id = c.partner_id where c.amount_cents <> 0 order by c.earned_at`,
  payouts: sql`select 'GP-' || lpad(p.number::text, 4, '0') as partner_no, x.id, x.period, x.amount_cents, x.status, x.transfer_id, x.failure, x.approved_at, x.sent_at, x.created_at from growth_payouts x join growth_partners p on p.id = x.partner_id order by x.created_at`,
};

/** Main owner: Growth Partner reports as CSV (logged). */
export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer?.user || !viewer.admin || !(await isMainOwner(viewer.user.id))) return new Response("Not found", { status: 404 });
  const type = new URL(req.url).searchParams.get("type") ?? "";
  const q = QUERIES[type];
  if (!q) return new Response("Not found", { status: 404 });
  const rows = (await db.execute(q)).rows as Record<string, unknown>[];
  const head = rows[0] ? Object.keys(rows[0]) : ["(no rows)"];
  await logActivity({ actorUserId: viewer.user.id, action: "growth.export", targetType: "growth", after: { type, rows: rows.length } });
  const body = [head.join(","), ...rows.map((r) => head.map((h) => cell(r[h])).join(","))].join("\n");
  return new Response("\ufeff" + body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="growth-${type}.csv"`, "cache-control": "private, no-store" } });
}
