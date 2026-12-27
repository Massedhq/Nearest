import { desc } from "drizzle-orm";
import { db, modelWaitlist } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => { const s = String(v ?? ""); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };

/** Main owner: non-student model sign-ups as a spreadsheet (CSV). */
export async function GET() {
  const { user } = await requireMainOwner();
  const rows = await db.select().from(modelWaitlist).orderBy(desc(modelWaitlist.createdAt));
  const lines = [["Name", "Email", "City", "State", "Status", "Joined", "Invitations sent", "Last invited"].map(cell).join(",")];
  for (const r of rows) lines.push([r.name, r.email, r.city, r.state, r.status, r.createdAt.toISOString().slice(0, 10), r.invites, r.invitedAt ? r.invitedAt.toISOString().slice(0, 10) : ""].map(cell).join(","));
  await logActivity({ actorUserId: user.id, action: "free_class.waitlist_downloaded", targetType: "model_waitlist", targetId: "all", after: { rows: rows.length } });
  return new Response("\ufeff" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="non-student-models.csv"` } });
}
