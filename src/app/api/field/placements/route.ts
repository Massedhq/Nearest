import { fieldActor } from "@/lib/team";
import { placementPerformance, BUSINESS_TYPES, MATERIALS, shownStage, STAGES } from "@/lib/placements";
import { centralToday } from "@/lib/field-tasks";
import { logActivity } from "@/lib/log";

/** Community placements results as CSV (owners only — each sees their own area; the main owner everything). */
export async function GET(req: Request) {
  const a = await fieldActor();
  if (!a || a.assistant) return new Response("Not allowed", { status: 403 });
  const u = new URL(req.url);
  const d = (k: string) => { const v = u.searchParams.get(k) ?? ""; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined; };
  const rows = await placementPerformance(a.scope, d("from"), d("to"));
  const today = centralToday();
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["Location code", "Business", "Business type", "City", "Distributor", "Status", "Poster type", "Headline", "Approached", "Start", "End", "Scans", "Votes", "Accounts", "Discounts added", "Discounts used", "Bookings"];
  const lines = [head.join(","), ...rows.map((r) => [r.locationCode, r.name, r.category ? BUSINESS_TYPES[r.category] ?? r.category : "", r.city, r.distributor,
    STAGES[shownStage({ status: r.status, endOn: r.endOn, extendedAt: r.extendedAt, deliverOn: r.deliverOn }, today)], r.material ? MATERIALS[r.material] ?? r.material : "", r.headline,
    r.approachedOn, r.startOn, r.endOn, r.scans, r.votes, r.registered, r.rewards, r.redeemed, r.bookings].map(esc).join(","))];
  await logActivity({ actorUserId: a.user.id, action: "field.placements_exported", targetType: "report", after: { rows: rows.length, from: d("from"), to: d("to") } });
  return new Response(lines.join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="community-placements-${today}.csv"` } });
}
