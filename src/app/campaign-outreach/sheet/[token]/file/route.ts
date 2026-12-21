import { employeeBySheetToken } from "@/lib/co/sheet-link";
import { buildCallSheet } from "@/lib/co/sheet";
import { logActivity } from "@/lib/log";

/** The caller's call sheet, built fresh from their current assignments every time (no sign-in — the private link is the key). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const e = await employeeBySheetToken(token);
  if (!e) return new Response("This call sheet link isn't active. Ask Nearest for a new one.", { status: 404 });
  const out = await buildCallSheet(e.id);
  if (!out) return new Response("Not found", { status: 404 });
  await logActivity({ actorUserId: null, action: "co.call_sheet_link_download", targetType: "co_employee", targetId: e.id, after: { employee: e.employeeNo, rows: out.count } });
  return new Response(new Uint8Array(out.buf), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${out.fileName}"`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
