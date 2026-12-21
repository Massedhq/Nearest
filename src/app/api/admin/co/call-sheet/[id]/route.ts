import { requireAdmin } from "@/lib/admin";
import { buildCallSheet } from "@/lib/co/sheet";
import { logActivity } from "@/lib/log";

/** The Excel call sheet for a spreadsheet caller — admins only. Every download is logged. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const out = await buildCallSheet(id);
  if (!out) return new Response("Not found", { status: 404 });
  await logActivity({ actorUserId: a.user.id, action: "co.call_sheet_downloaded", targetType: "co_employee", targetId: id, after: { employee: out.employee.employeeNo, rows: out.count } });
  return new Response(new Uint8Array(out.buf), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${out.fileName}"`, "Cache-Control": "no-store" } });
}
