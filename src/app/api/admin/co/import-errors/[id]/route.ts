import { eq } from "drizzle-orm";
import { db, coImports } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { toCsv } from "@/lib/co/exports";

/** Import error report: every row that was skipped or imported with a warning. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const imp = await db.query.coImports.findFirst({ where: eq(coImports.id, id) });
  if (!imp) return new Response("Not found", { status: 404 });
  const csv = toCsv({ header: ["Row in file", "Business name", "Result"], rows: imp.errors.map((e) => [e.row, e.name ?? "", e.reason]) });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="import-report-${imp.fileName.replace(/[^a-z0-9.-]+/gi, "-")}.csv"`, "Cache-Control": "no-store" } });
}
