import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/admin";
import { currentCampaign, readFilters } from "@/lib/co/admin";
import { buildExport, toCsv, EXPORTS } from "@/lib/co/exports";
import { logActivity } from "@/lib/log";

/** Campaign Outreach CSV downloads — admins only (callers can never export). Respects the page's filters. */
export async function GET(req: Request) {
  const a = await requireAdmin();
  const u = new URL(req.url);
  const type = u.searchParams.get("type") ?? "";
  if (!EXPORTS[type]) return new Response("Unknown export", { status: 400 });
  const c = await currentCampaign(u.searchParams.get("c") ?? (await cookies()).get("co_c")?.value);
  const f = readFilters(Object.fromEntries(u.searchParams.entries()));
  const out = await buildExport(type, c.id, f, { trialLimit: c.trialLimit });
  if (!out) return new Response("Unknown export", { status: 400 });
  await logActivity({ actorUserId: a.user.id, action: "co.export", targetType: "co_campaign", targetId: c.id, after: { type, filters: f, rows: out.rows.length } });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const name = `${c.name}-${type}-${day}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new Response(toCsv(out), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "no-store" } });
}
