import { eq } from "drizzle-orm";
import { db, classDates } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { roster, dayLabel } from "@/lib/class-series";
import { fmtTime } from "@/lib/time";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => { const s = String(v ?? ""); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };

/** Main owner: one Sunday's roster as a spreadsheet (CSV). */
export async function GET(req: Request) {
  const { user } = await requireMainOwner();
  const id = new URL(req.url).searchParams.get("date") ?? "";
  const d = /^[0-9a-f-]{36}$/.test(id) ? await db.query.classDates.findFirst({ where: eq(classDates.id, id) }) : null;
  if (!d) return new Response("Not found", { status: 404 });
  const rows = await roster(d.id);
  const lines = [["Side", "First name", "Last name", "Email", "City", "Status", "Signed up", "Bag"].map(cell).join(",")];
  for (const r of rows) lines.push([r.h.side === "pro" ? "Professional" : "Student", r.first, r.last, r.email, r.city, r.h.status, r.h.signedAt ? `${dayLabel(r.h.signedAt)} ${fmtTime(r.h.signedAt)}` : "", r.h.bagStatus === "none" ? "" : r.h.bagStatus].map(cell).join(","));
  await logActivity({ actorUserId: user.id, action: "free_class.roster_downloaded", targetType: "class_date", targetId: d.id, after: { rows: rows.length } });
  return new Response("\ufeff" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="fluffy-ponytail-${d.startsAt.toISOString().slice(0, 10)}.csv"` } });
}
