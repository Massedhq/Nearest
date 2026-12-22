import Link from "next/link";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { CodeForm } from "@/components/co/CodeForm";
import { createEmployee, workAsCaller, revealAccessCode, deleteEmployee, setEmployeeStatus } from "@/app/admin/co-actions";
import { CoConfirmAction } from "@/components/co/AreaAssignForm";
import { AccessNumber } from "@/components/co/AccessNumber";
import { performance, employeesFor } from "@/lib/co/admin";
import { areaBoard, areaText } from "@/lib/co/areas";
import { AreaPicker } from "@/components/co/AreaPicker";
import { TRIAL, EMP_STATUS } from "@/lib/co/constants";

export const metadata = { title: "Employee Management" };
export const dynamic = "force-dynamic";

const TZS = ["America/Chicago", "America/New_York", "America/Denver", "America/Los_Angeles", "America/Phoenix", "Asia/Manila", "Asia/Kolkata", "Africa/Lagos", "Africa/Nairobi", "Europe/London", "America/Mexico_City", "America/Bogota", "America/Jamaica"];

export default async function Employees({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const { campaign, campaigns } = await coPage();
  const rows = await performance(null);
  const board = await areaBoard(campaign.id, await employeesFor(campaign.id));
  const fmt = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
  return (
    <CoShell active="employees" title="Employee Management" campaign={campaign} campaigns={campaigns} back="/admin/co/employees">
      <section className="card row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div className="col g4" style={{ minWidth: 0, flex: 1 }}>
          <span className="b">Work the calling list yourself</span>
          <span className="xs muted">Opens the same caller workspace your employees use, signed in as you — no access number. Give yourself businesses in Call Assignments like any caller; your call reports show your name.</span>
        </div>
        <form action={workAsCaller}><button className="btn sm" type="submit">Open my calling workspace</button></form>
      </section>
      <section className="card col g8">
        <span className="b">Employees</span>
        {deleted && <p className="okmsg" role="status">{deleted.slice(0, 120)} was deleted. Their businesses are unassigned again and their call reports are kept as history.</p>}
        <span className="xs muted">Deny access = they can't sign in to the CRM (you can give it back any time). Delete = closes the account and removes them from the system for good.</span>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>ID</th><th>Name</th><th>Campaign / cities</th><th>Trial</th><th>Access</th><th>Assigned</th><th>Completed</th><th>Confirmed</th><th>Follow-ups</th><th>Last activity</th><th /></tr></thead><tbody>
          {rows.map(({ e, assigned, completed, confirmed, followUpsPending }) => (
            <tr key={e.id}>
              <td className="b">{e.employeeNo}</td><td>{e.firstName} {e.lastName}{e.adminUserId && <span className="tag" style={{ marginLeft: 6 }}>Owner</span>}<div className="xs muted">{e.adminUserId ? "Signs in from admin" : `${e.country ?? ""} · ${e.timeZone}`}</div></td>
              <td className="xs">{campaigns.find((x) => x.id === e.campaignId)?.name ?? "—"}<div className="muted">{areaText(e.cities)}</div></td>
              <td><span className="tag">{TRIAL[e.trialStatus]}</span></td>
              <td><span className={`tag ${e.status === "active" ? "ok" : "bad"}`}>{EMP_STATUS[e.status]}</span>{e.codeExpiresAt && <div className="xs muted">Number expires {e.codeExpiresAt.toLocaleDateString("en-US", { timeZone: "America/Chicago" })}</div>}{e.codeHash && <div style={{ marginTop: 4 }}><AccessNumber id={e.id} first={e.firstName} reveal={revealAccessCode} /></div>}<div style={{ marginTop: 4 }}><a className="link xs" href={`/api/admin/co/call-sheet/${e.id}`}>Download call sheet (Excel)</a> · <a className="link xs" href={`/admin/co/employees/${e.id}#call-sheet`}>Their call sheet link</a></div></td>
              <td>{assigned}</td><td>{completed}</td><td>{confirmed}</td><td>{followUpsPending}</td><td className="xs">{fmt(e.lastActiveAt)}</td>
              <td><div className="col g4" style={{ alignItems: "flex-start" }}>
                <Link className="link xs" href={`/admin/co/employees/${e.id}`}>Open</Link>
                <form action={setEmployeeStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value={e.status === "active" ? "revoked" : "active"} /><button className="link xs" type="submit">{e.status === "active" ? "Deny access" : "Give access back"}</button></form>
                <CoConfirmAction action={deleteEmployee} fields={{ id: e.id }} label="Delete" className="link xs" ask={`Delete ${e.firstName} for good?`} />
              </div></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={11} className="muted">No employees yet.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="card col g8">
        <span className="b">Add an employee</span>
        <p className="xs muted" style={{ margin: 0 }}>No email, username or password — Nearest makes a 10-digit access number. You can see it again, copy it and send it from the Employees list or their page. They sign in at usenearest.com/campaign-outreach.</p>
        <CodeForm action={createEmployee} submitLabel="Create employee and access number">
          <div className="grid2">
            <label className="col g4 xs">First name<input className="field" name="firstName" required /></label>
            <label className="col g4 xs">Last name<input className="field" name="lastName" required /></label>
            <label className="col g4 xs">Country<input className="field" name="country" placeholder="United States" /></label>
            <label className="col g4 xs">Time zone<select className="field" name="timeZone" defaultValue="America/Chicago">{TZS.map((z) => <option key={z}>{z}</option>)}</select></label>
            <label className="col g4 xs">Campaign<select className="field" name="campaignId" defaultValue={campaign.id}>{campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="col g4 xs">Employment start<input className="field" type="date" name="startsOn" /></label>
            <label className="col g4 xs">Employment end<input className="field" type="date" name="endsOn" /></label>
            <label className="col g4 xs">Access number expires (optional)<input className="field" type="date" name="codeExpires" /></label>
            <AreaPicker regions={board.regions} />
          </div>
        </CodeForm>
      </section>
    </CoShell>
  );
}
