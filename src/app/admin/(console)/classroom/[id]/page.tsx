import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { enrollmentDetail, getTerms, shirtOf, listOf } from "@/lib/classroom";
import { setEnrollmentStatus, resendGuardianAdmin, askToResign } from "@/app/admin/classroom-actions";
import { TZ } from "@/lib/time";

export const metadata = { title: "Nearest Classroom — enrollment" };
export const dynamic = "force-dynamic";

const when = (d: Date | null | undefined) => (d ? d.toLocaleString("en-US", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }) : "—");
const STATUS: Record<string, string> = { active: "Enrolled", pending_guardian: "Waiting for parent/guardian", paused: "Paused", removed: "Removed" };
const HOLD: Record<string, string> = { held: "Seat held", ready: "Ready to sign up", waiver: "Waiting for guardian", signed: "Signed up", standby: "Standby", released: "Released", given_up: "Gave up", cancelled: "Cancelled" };

/** Main owner: one Classroom enrollment — details, signed agreement, workshops, and pause / remove / resend / re-sign. */
export default async function ClassroomEnrollment({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d, terms] = await Promise.all([enrollmentDetail(id), getTerms()]);
  if (!d) notFound();
  const { msg } = await searchParams;
  const e = d.e;
  const p = (e.prefs ?? {}) as Record<string, unknown>;
  const row = (k: string, v: React.ReactNode) => <div className="row between small" style={{ padding: "7px 0", borderBottom: "1px solid #1C1C1F" }}><span className="muted">{k}</span><span style={{ textAlign: "right" }}>{v || "—"}</span></div>;
  const status = (s: string, label: string, ghost = true) => (
    <form action={setEnrollmentStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value={s} /><button className={ghost ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }}>{label}</button></form>
  );
  return (
    <>
      <AdminHead eyebrow={`Nearest Classroom · ${e.kind === "pro" ? "Professional" : "Model"}`} title={[d.first, d.last].filter(Boolean).join(" ") || "Enrollment"} right={<Link className="link small" href={`/admin/classroom?tab=${e.kind}`}>← All {e.kind === "pro" ? "professionals" : "models"}</Link>} />
      {msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{msg}</span></div>}
      <div className="acols">
        <div className="col" style={{ gap: 14 }}>
          <div className="card" style={{ gap: 0 }}>
            <span className="eyebrow" style={{ paddingBottom: 6 }}>Enrollment</span>
            {row("Status", <b>{STATUS[e.status] ?? e.status}</b>)}
            {e.statusNote && row("Note", e.statusNote)}
            {row("Email", d.email)}{row("Phone", d.phone)}
            {row("Account", d.type === "professional" ? "Professional" : d.type === "student" ? `Student · ${d.verified === "verified" ? "verified" : "not verified"}` : "Nearest account (18+)")}
            {row("City / ZIP", [d.city ? `${d.city}, ${d.cityState}` : "", e.zip].filter(Boolean).join(" · "))}
            {e.kind === "pro" && row("Main service", d.category)}
            {row(e.kind === "pro" ? "Wants to learn" : "Styles", listOf(p.styles))}
            {row(e.kind === "pro" ? "Experience" : "Hair length", listOf(e.kind === "pro" ? p.experience : p.length))}
            {row("Usually available", listOf(p.days))}{row("Will travel", listOf(p.travel))}
            {row("T-shirt size", shirtOf(e))}
            {e.kind === "model" && row("Allergies", e.allergies)}
            {row("Terms", e.termsVersion === terms.version ? `v${e.termsVersion} (current)` : <span style={{ color: "#E3C58A" }}>v{e.termsVersion} — current is v{terms.version}</span>)}
            {row("Signed", `${e.printedName ?? "—"} · ${when(e.signedAt)}`)}
            {(e.guardianEmail || e.guardianSignedAt) && row("Parent / guardian", e.guardianSignedAt ? `${e.guardianName ?? e.guardianPrinted} (${e.guardianRelationship}) · ${when(e.guardianSignedAt)}` : `Link sent to ${e.guardianEmail} · ${when(e.guardianSentAt)}`)}
            {row("Enrolled", when(e.createdAt))}
          </div>
          <Link className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} href={`/classroom/agreement/${e.id}`} target="_blank">View / print the signed agreement</Link>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Actions</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {e.status !== "active" && e.status !== "pending_guardian" && status("active", "Make active", false)}
              {e.status !== "paused" && e.status !== "removed" && status("paused", "Pause")}
              {e.status !== "removed" && status("removed", "Remove")}
              {e.status === "pending_guardian" && <form action={resendGuardianAdmin}><input type="hidden" name="id" value={e.id} /><button className="btn ghost sm" style={{ width: "auto" }}>Resend guardian link</button></form>}
              {e.termsVersion !== terms.version && <form action={askToResign}><input type="hidden" name="id" value={e.id} /><button className="btn ghost sm" style={{ width: "auto" }}>Ask to sign the current Terms</button></form>}
            </div>
            <span className="xs muted">Paused or removed members don&apos;t get workshop notices or early access. Their signed agreement is kept.</span>
          </div>
          <div className="card" style={{ gap: 6 }}>
            <span className="eyebrow">Workshops</span>
            {d.holds.length === 0 && <span className="small muted">None yet.</span>}
            {d.holds.map((h) => <span key={h.h.id} className="row between small"><span>{e.kind === "pro" ? h.title : h.studentTitle ?? h.title} · {when(h.d.startsAt)}</span><span className="muted">{HOLD[h.h.status] ?? h.h.status}{h.h.checkedInAt ? " · checked in" : ""}</span></span>)}
          </div>
        </div>
      </div>
    </>
  );
}
