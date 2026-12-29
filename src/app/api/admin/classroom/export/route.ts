import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { adminEnrollments, readAdminFilters, shirtOf, listOf } from "@/lib/classroom";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => { const s = String(v ?? ""); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 16).replace("T", " ") : "");

/** Main owner: Nearest Classroom enrollments (same filters as the page) as a spreadsheet (CSV). */
export async function GET(req: Request) {
  const { user } = await requireMainOwner();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const kind = sp.tab === "model" ? "model" : "pro";
  const f = readAdminFilters(sp);
  const { rows, termsVersion } = await adminEnrollments(kind, f);
  const head = ["First name", "Last name", "Email", "Phone", "Account", "Account status", "Student", "City", "State", "ZIP", "Main service", kind === "pro" ? "Wants to learn" : "Styles", kind === "pro" ? "Experience" : "Hair length", "Usually available", "Will travel", "T-shirt size", "Allergies", "Enrollment", "Terms version", "Current terms", "Signed by", "Signed at", "Guardian", "Guardian signed at", "Workshops", "Enrolled"];
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    const p = (r.e.prefs ?? {}) as Record<string, unknown>;
    lines.push([r.first, r.last, r.email, r.phone, r.type, r.accountStatus, r.type === "student" ? (r.verified === "verified" ? "Verified" : "Not verified") : "Not a student", r.city, r.cityState, r.e.zip, r.category,
      listOf(p.styles), listOf(kind === "pro" ? p.experience : p.length), listOf(p.days), listOf(p.travel), shirtOf(r.e), r.e.allergies, r.e.status, r.e.termsVersion, r.e.termsVersion === termsVersion ? "Yes" : "No",
      r.e.printedName, iso(r.e.signedAt), r.e.guardianName ?? r.e.guardianEmail ?? "", iso(r.e.guardianSignedAt), r.workshops, iso(r.e.createdAt)].map(cell).join(","));
  }
  await logActivity({ actorUserId: user.id, action: "classroom.exported", targetType: "classroom_enrollment", targetId: kind, after: { rows: rows.length, filters: f } });
  return new Response("\ufeff" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="nearest-classroom-${kind === "pro" ? "professionals" : "models"}.csv"` } });
}
