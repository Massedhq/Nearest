import { asc, inArray } from "drizzle-orm";
import { db, hubSchools, hubContacts } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { kindLabel, officeLine, STATUS_LABEL, INTEREST } from "@/lib/hub/data";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Counselors Outreach Corner spreadsheet: one row per person (schools with nobody yet get one row). */
export async function GET() {
  const { user } = await requireAdmin();
  const schools = await db.select().from(hubSchools).orderBy(asc(hubSchools.city), asc(hubSchools.name));
  const contacts = schools.length ? await db.select().from(hubContacts).where(inArray(hubContacts.schoolId, schools.map((s) => s.id))).orderBy(asc(hubContacts.position)) : [];
  const head = ["School", "Type", "District", "Street", "City", "State", "ZIP", "School phone", "Website", "School status", "Contact #", "Name", "Title", "Phone", "Ext", "Email", "In the office", "Best time", "Interest", "Notes", "Added by", "Added"];
  const lines = [head.map(cell).join(",")];
  for (const s of schools) {
    const cs = contacts.filter((c) => c.schoolId === s.id);
    const base = [s.name, kindLabel(s.kind), s.district, s.street, s.city, s.state, s.zip, s.phone, s.website, STATUS_LABEL[s.status] ?? s.status];
    const tail = [s.addedByName, s.createdAt.toISOString().slice(0, 10)];
    if (!cs.length) lines.push([...base, "", "", "", "", "", "", "", "", "", "", ...tail].map(cell).join(","));
    cs.forEach((c, i) => lines.push([...base, i + 1, c.name, c.title, c.phone, c.phoneExt, c.email, officeLine(c), c.bestTime, INTEREST.find((x) => x.id === c.interest)?.label, c.notes, ...tail].map(cell).join(",")));
  }
  await logActivity({ actorUserId: user.id, action: "hub.exported", targetType: "hub_school", after: { schools: schools.length } });
  return new Response("\uFEFF" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="counselors-outreach-corner.csv"` } });
}
