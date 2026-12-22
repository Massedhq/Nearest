import { requireAdmin } from "@/lib/admin";
import { listTargets, readTargetFilters, TARGET_CSV_HEADER, targetCsvRow } from "@/lib/targets";
import { toCsv } from "@/lib/co/exports";
import { logActivity } from "@/lib/log";

/** Target List as a spreadsheet (CSV) — admins only, same filters as the page. */
export async function GET(req: Request) {
  const a = await requireAdmin();
  const f = readTargetFilters(Object.fromEntries(new URL(req.url).searchParams.entries()));
  const rows = await listTargets(f);
  await logActivity({ actorUserId: a.user.id, action: "targets.export", targetType: "target_contact", after: { filters: f, rows: rows.length } });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  return new Response(toCsv({ header: TARGET_CSV_HEADER, rows: rows.map(targetCsvRow) }), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nearest-target-list-${day}.csv"`, "Cache-Control": "no-store" },
  });
}
