import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { demoRequestsList } from "@/lib/demo";

export const dynamic = "force-dynamic";
const cell = (v: unknown) => { const s = String(v ?? ""); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

/** Demo service requests as a spreadsheet (CSV). */
export async function GET(req: Request) {
  const { user } = await requireAdmin();
  const status = new URL(req.url).searchParams.get("status") ?? undefined;
  const rows = await demoRequestsList({ status });
  const lines = [["When", "Service", "Category", "City", "Sample profile", "Name", "Email", "Has an account", "Note", "Status"].map(cell).join(",")];
  for (const r of rows) lines.push([r.createdAt.toISOString().slice(0, 16).replace("T", " "), r.serviceName, r.categoryName, r.cityName, r.demoName, r.name, r.email, r.userId ? "Yes" : "No", r.note, r.status].map(cell).join(","));
  await logActivity({ actorUserId: user.id, action: "demo.requests_exported", targetType: "demo_request", targetId: status ?? "all", after: { rows: rows.length } });
  return new Response("\ufeff" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="demo-service-requests.csv"' } });
}
