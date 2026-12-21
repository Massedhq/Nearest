import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db, coEmployees, coSessions, coLoginAttempts, coBusinesses, coCallReports } from "@/db";
import { coPage } from "@/lib/co/page";
import { performance, employeesFor } from "@/lib/co/admin";
import { areaBoard, areasForForm, areaText } from "@/lib/co/areas";
import { AreaPicker } from "@/components/co/AreaPicker";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { CodeForm } from "@/components/co/CodeForm";
import { ReportCard } from "@/components/co/ReportCard";
import { updateEmployee, resetEmployeeCode, setEmployeeStatus, endEmployeeSessions, saveTrialReview, trialAction, revealAccessCode, uploadCallSheet, deleteEmployee, callSheetLink } from "@/app/admin/co-actions";
import { CoConfirmAction } from "@/components/co/AreaAssignForm";
import { CallSheet } from "@/components/co/CallSheet";
import { AccessNumber } from "@/components/co/AccessNumber";
import { TRIAL, EMP_STATUS, OUTCOMES, fullAddress } from "@/lib/co/constants";

export const metadata = { title: "Employee" };
export const dynamic = "force-dynamic";
const tx = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const TZS = ["America/Chicago", "America/New_York", "America/Denver", "America/Los_Angeles", "America/Phoenix", "Asia/Manila", "Asia/Kolkata", "Africa/Lagos", "Africa/Nairobi", "Europe/London", "America/Mexico_City", "America/Bogota", "America/Jamaica"];
const REASON: Record<string, string> = { ok: "Signed in", bad_code: "Wrong number", locked: "Too many tries", suspended: "Suspended", revoked: "Access revoked", expired: "Number expired", ended: "Employment ended", campaign: "Campaign not running", logout: "Logged out", idle: "Timed out", admin: "Signed out by admin", code_reset: "Number reset" };

export default async function Employee({ params }: { params: Promise<{ id: string }> }) {
  const { campaign, campaigns } = await coPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) notFound();
  const [perf, sessions, attempts, list, recent] = await Promise.all([
    performance(e.campaignId).then((rows) => rows.find((r) => r.e.id === id)),
    db.select().from(coSessions).where(eq(coSessions.employeeId, id)).orderBy(desc(coSessions.createdAt)).limit(20),
    db.select().from(coLoginAttempts).where(eq(coLoginAttempts.employeeId, id)).orderBy(desc(coLoginAttempts.at)).limit(20),
    db.select().from(coBusinesses).where(and(eq(coBusinesses.assignedTo, id), isNotNull(coBusinesses.assignSeq))).orderBy(asc(coBusinesses.assignSeq)),
    db.select().from(coCallReports).where(eq(coCallReports.employeeId, id)).orderBy(desc(coCallReports.submittedAt)).limit(10),
  ]);
  const p = perf;
  const board = await areaBoard(e.campaignId ?? campaign.id, await employeesFor(e.campaignId ?? campaign.id));
  const myAreas = areasForForm(e.cities);
  const live = sessions.filter((s) => !s.endedAt && s.expiresAt > new Date());
  const stat = (l: string, v: string | number, hint?: string) => <div key={l} className="card" style={{ gap: 4 }}><span className="xs muted">{l}</span><span className="stat">{v}</span>{hint && <span className="xs muted">{hint}</span>}</div>;
  return (
    <CoShell active="employees" title={`${e.firstName} ${e.lastName}`} campaign={campaign} campaigns={campaigns} back="/admin/co/employees">
      <Link className="link xs" href="/admin/co/employees">← Employees</Link>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <span className="tag solid">{e.employeeNo}</span><span className="tag">{TRIAL[e.trialStatus]}</span>
        <span className={`tag ${e.status === "active" ? "ok" : "bad"}`}>{EMP_STATUS[e.status]}</span>
        <span className="tag">{live.length ? "Signed in now" : "Not signed in"}</span>
        <span className="xs muted">First login {tx(e.firstLoginAt)} · last activity {tx(e.lastActiveAt)}</span>
      </div>
      {p && <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(170px,1fr))" }}>
        {stat("Assigned", p.assigned)}{stat("Completed", p.completed, "Has at least one report")}{stat("Remaining", p.remaining)}
        {stat("Logged attempts", p.attempts, "Employee-reported")}{stat("Decision-makers reached", p.decisionMakers)}{stat("Interested", p.interested)}
        {stat("Confirmed", p.confirmed)}{stat("Declined", p.declined)}{stat("Follow-ups pending", p.followUpsPending)}{stat("Overdue follow-ups", p.followUpsOverdue)}
        {stat("Promotion permissions", p.promos)}
        {stat("Completion rate", `${p.rates.completion}%`, "Completed ÷ assigned")}{stat("Decision-maker rate", `${p.rates.decisionMaker}%`, "Reached ÷ businesses attempted")}
        {stat("Confirmation rate", `${p.rates.confirmation}%`, "Confirmed ÷ businesses attempted")}{stat("Follow-up completion", `${p.rates.followUp}%`, "Done ÷ scheduled")}
      </div>}
      <section className="card col g8">
        <span className="b">Trial review</span>
        <span className="xs muted">Nothing is released automatically. Approving the trial doesn&apos;t give out more businesses — use Release.</span>
        <ActionForm action={saveTrialReview} submitLabel="Save review notes" buttonClass="btn ghost sm">
          <input type="hidden" name="id" value={e.id} />
          <label className="col g4 xs">Note quality<select className="field" name="noteQuality" defaultValue={e.noteQuality ?? ""}><option value="">Not rated</option><option value="good">Good</option><option value="fair">Fair</option><option value="needs_work">Needs work</option></select></label>
          <label className="col g4 xs">Review notes<textarea className="field" name="reviewNotes" rows={3} defaultValue={e.reviewNotes ?? ""} /></label>
        </ActionForm>
        <div className="grid2">
          <ActionForm action={trialAction} submitLabel="Approve Trial" buttonClass="btn sm"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="act" value="approve" /></ActionForm>
          <ActionForm action={trialAction} submitLabel="Extend Trial" buttonClass="btn ghost sm"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="act" value="extend" />
            <label className="col g4 xs">Add businesses now (optional)<input className="field" name="count" type="number" min={0} max={2000} defaultValue={0} /></label></ActionForm>
          <ActionForm action={trialAction} submitLabel="Release Additional Assignments" buttonClass="btn sm"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="act" value="release" />
            <label className="col g4 xs">How many<input className="field" name="count" type="number" min={1} max={2000} defaultValue={50} /></label></ActionForm>
          <div className="col g8">
            <ActionForm action={trialAction} submitLabel="Pause Employee" buttonClass="btn ghost sm"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="act" value="pause" /></ActionForm>
            <ActionForm action={trialAction} submitLabel="End Employee Access" buttonClass="btn ghost sm"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="act" value="end" /></ActionForm>
          </div>
        </div>
      </section>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card col g8">
          <span className="b">Access</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {(["active", "suspended", "revoked"] as const).filter((s) => s !== e.status).map((s) => <form key={s} action={setEmployeeStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value={s} /><button className="btn ghost sm">{s === "active" ? "Give CRM access back" : s === "suspended" ? "Pause (suspend)" : "Deny CRM access"}</button></form>)}
            {live.length > 0 && <form action={endEmployeeSessions}><input type="hidden" name="id" value={e.id} /><button className="btn ghost sm">Sign out everywhere</button></form>}
          </div>
          <div className="col" style={{ gap: 4 }}>
            <span className="xs muted">Employee ID <b>{e.employeeNo}</b> · access number</span>
            <AccessNumber id={e.id} first={e.firstName} reveal={revealAccessCode} />
          </div>
          <CodeForm action={resetEmployeeCode} submitLabel="Reset access number" className="col g8"><input type="hidden" name="id" value={e.id} />
            <span className="xs muted">Makes a new number and signs them out. The old number stops working at once. You can see, copy and resend the number here any time.</span></CodeForm>
          <span className="b small" style={{ marginTop: 8 }}>Sign-ins</span>
          {sessions.length ? sessions.map((s) => <span key={s.id} className="xs">{tx(s.createdAt)} → {s.endedAt ? `${tx(s.endedAt)} (${REASON[s.endedReason ?? ""] ?? s.endedReason})` : s.expiresAt > new Date() ? "still signed in" : "expired"} · {s.ip ?? ""}</span>) : <span className="xs muted">Never signed in.</span>}
          {attempts.some((a) => !a.ok) && <><span className="b small">Refused tries</span>{attempts.filter((a) => !a.ok).map((a) => <span key={a.id} className="xs">{tx(a.at)} · {REASON[a.reason ?? ""] ?? a.reason} · {a.ip}</span>)}</>}
        </section>
        <section className="card col g8">
          <span className="b">Details</span>
          <ActionForm action={updateEmployee} submitLabel="Save details" buttonClass="btn sm">
            <input type="hidden" name="id" value={e.id} />
            <div className="grid2">
              <label className="col g4 xs">First name<input className="field" name="firstName" defaultValue={e.firstName} /></label>
              <label className="col g4 xs">Last name<input className="field" name="lastName" defaultValue={e.lastName} /></label>
              <label className="col g4 xs">Country<input className="field" name="country" defaultValue={e.country ?? ""} /></label>
              <label className="col g4 xs">Time zone<select className="field" name="timeZone" defaultValue={e.timeZone}>{[...new Set([e.timeZone, ...TZS])].map((z) => <option key={z}>{z}</option>)}</select></label>
              <label className="col g4 xs">Campaign<select className="field" name="campaignId" defaultValue={e.campaignId ?? ""}>{campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label className="col g4 xs">Start<input className="field" type="date" name="startsOn" defaultValue={e.startsOn ?? ""} /></label>
              <label className="col g4 xs">End<input className="field" type="date" name="endsOn" defaultValue={e.endsOn ?? ""} /></label>
              <label className="col g4 xs">Access number expires<input className="field" type="date" name="codeExpires" defaultValue={e.codeExpiresAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(e.codeExpiresAt) : ""} /></label>
              <AreaPicker regions={board.regions} checked={myAreas.regions} places={myAreas.places} employeeId={e.id} />
            </div>
          </ActionForm>
        </section>
      </div>
      <CallSheet id={e.id} first={e.firstName} count={list.length} upload={uploadCallSheet} linkAction={callSheetLink} />
      <section className="card col g8">
        <div className="row" style={{ justifyContent: "space-between" }}><span className="b">Calling list ({list.length})</span><a className="link xs" href={`/api/admin/co/export?type=employee&employee=${e.id}`}>Download (CSV)</a></div>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>#</th><th>Business</th><th>Address</th><th>Last result</th></tr></thead><tbody>
          {list.map((b, i) => <tr key={b.id}><td>{i + 1}</td><td><Link className="link" href={`/admin/co/businesses/${b.id}`}>{b.name}</Link></td><td className="xs">{fullAddress(b)}</td><td className="xs">{OUTCOMES[b.lastOutcome]}</td></tr>)}
          {!list.length && <tr><td colSpan={4} className="muted">Nothing assigned.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="card col g8" id="close-account">
        <span className="b">Close this employee&apos;s account</span>
        <span className="xs muted"><b>Deny CRM access</b> (in Access above) stops them signing in right away and keeps everything, so you can give access back later. <b>Delete from the system</b> closes the account for good: they&apos;re signed out, their access number stops working, the {list.length} business{list.length === 1 ? "" : "es"} on their list go back to unassigned, their open follow-ups become unassigned (reassign them in Follow-ups) and they&apos;re removed from Employees. Their call reports stay as history with their name. This can&apos;t be undone.</span>
        <CoConfirmAction action={deleteEmployee} fields={{ id: e.id }} label={`Delete ${e.firstName} from the system`} className="btn ghost sm" ask={`Delete ${e.firstName} ${e.lastName} for good? This can't be undone.`} />
      </section>
      <section className="card col g8"><span className="b">Latest call reports</span>{recent.length ? recent.map((r) => <ReportCard key={r.id} r={r} />) : <span className="xs muted">None yet.</span>}</section>
    </CoShell>
  );
}
