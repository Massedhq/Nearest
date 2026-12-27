import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/admin";
import { listEmployees } from "@/lib/hub/data";
import { CodeAction } from "@/components/hub/CodeAction";
import { HubConfirm } from "@/components/hub/HubConfirm";
import { createHubEmployee, showHubCode, resetHubCode, setHubEmployeeStatus, updateHubEmployee, deleteHubEmployee } from "@/app/admin/hub-actions";

export const metadata = { title: "Hub employees" };
export const dynamic = "force-dynamic";

const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d) : "Never");

/** Hub employees: each gets an employee number (H01…) and a 10-digit access number to sign in at usenearest.com/hub. */
export default async function HubEmployees() {
  await requireAdmin();
  const rows = await listEmployees();
  return (
    <>
      <AdminHead eyebrow="Counselors Outreach Corner" title="Hub employees" />
      <div className="co" style={{ minHeight: 0, borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 14, maxWidth: 880 }}>
        <div className="card">
          <h3>Add an employee</h3>
          <p className="sm muted" style={{ margin: 0 }}>They get their own employee number and access number. Copy the message and send it to them — it has the link and their number.</p>
          <CodeAction action={createHubEmployee} label="Add employee & make access number" buttonClass="btn sm">
            <div className="sub">
              <label className="f">First name<input type="text" name="first" required autoComplete="off" /></label>
              <label className="f">Last name<input type="text" name="last" autoComplete="off" /></label>
              <label className="f">Email (optional)<input type="email" name="email" autoComplete="off" /></label>
              <label className="f">Phone (optional)<input type="tel" name="phone" autoComplete="off" /></label>
            </div>
            <label className="f">Notes (optional)<input type="text" name="notes" autoComplete="off" placeholder="Works Lewisville ISD and Denton ISD" /></label>
          </CodeAction>
        </div>

        <div className="card">
          <h3>Employees ({rows.length})</h3>
          {!rows.length && <p className="muted" style={{ margin: 0 }}>No Hub employees yet.</p>}
          {rows.map((e) => (
            <div key={e.id} style={{ border: "1px solid #E6E1D8", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="row" style={{ justifyContent: "space-between" }}>
                <span className="b">{e.firstName} {e.lastName} · {e.employeeNo}</span>
                <span className={e.status === "active" ? "pill good" : "pill warn"}>{e.status === "active" ? "Active" : "Paused"}</span>
              </span>
              <span className="xs muted">{[e.email, e.phone].filter(Boolean).join(" · ") || "No email or phone saved"} · Last in the Hub: {fmt(e.lastActiveAt)}</span>
              {e.notes && <span className="sm">{e.notes}</span>}
              <div className="row" style={{ alignItems: "flex-start" }}>
                <CodeAction action={showHubCode} label="Show access number"><input type="hidden" name="id" value={e.id} /></CodeAction>
                <CodeAction action={resetHubCode} label="New access number"><input type="hidden" name="id" value={e.id} /></CodeAction>
                <form action={setHubEmployeeStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value={e.status === "active" ? "paused" : "active"} />
                  <button className="btn ghost sm" type="submit">{e.status === "active" ? "Pause access" : "Give access back"}</button></form>
                <form action={deleteHubEmployee}><input type="hidden" name="id" value={e.id} /><HubConfirm label="Delete employee" ask="Delete their Hub login? Schools they added stay." /></form>
              </div>
              <details className="sec"><summary>Edit details</summary>
                <ActionForm action={updateHubEmployee} submitLabel="Save" className="col" buttonClass="btn sm">
                  <input type="hidden" name="id" value={e.id} />
                  <div className="sub" style={{ paddingTop: 8 }}>
                    <label className="f">First name<input type="text" name="first" defaultValue={e.firstName} required /></label>
                    <label className="f">Last name<input type="text" name="last" defaultValue={e.lastName} /></label>
                    <label className="f">Email<input type="email" name="email" defaultValue={e.email ?? ""} /></label>
                    <label className="f">Phone<input type="tel" name="phone" defaultValue={e.phone ?? ""} /></label>
                  </div>
                  <label className="f">Notes<input type="text" name="notes" defaultValue={e.notes ?? ""} /></label>
                </ActionForm>
              </details>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
