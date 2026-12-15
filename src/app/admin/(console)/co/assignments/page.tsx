import { coPage } from "@/lib/co/page";
import { employeesFor, placesFor, performance } from "@/lib/co/admin";
import { eligibleCount } from "@/lib/co/assign";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveAssignmentRules, divideAction, assignAreaAction, reassignAction } from "@/app/admin/co-actions";

export const metadata = { title: "Call Assignments" };
export const dynamic = "force-dynamic";

export default async function Assignments() {
  const { campaign: c, campaigns } = await coPage();
  const [emps, places, eligible, perf] = await Promise.all([employeesFor(c.id), placesFor(c.id), eligibleCount(c.id), performance(c.id)]);
  const active = emps.filter((e) => e.status === "active");
  const opt = (list: string[]) => list.map((x) => <option key={x} value={x}>{x}</option>);
  return (
    <CoShell active="assignments" title="Call Assignments" campaign={c} campaigns={campaigns} back="/admin/co/assignments">
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        <div className="card" style={{ gap: 4 }}><span className="xs muted">Ready to hand out</span><span className="stat">{eligible}</span><span className="xs muted">Unassigned, has a phone, not confirmed / closed / do-not-contact</span></div>
        {perf.map((p) => <div key={p.e.id} className="card" style={{ gap: 4 }}><span className="xs muted">{p.e.employeeNo} {p.e.firstName}</span><span className="stat">{p.completed} / {p.assigned}</span><span className="xs muted">completed / assigned · {p.remaining} left</span></div>)}
      </div>
      <section className="card col g8">
        <span className="b">Rules</span>
        <ActionForm action={saveAssignmentRules} submitLabel="Save rules" buttonClass="btn sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <label className="check small"><input type="checkbox" name="trialMode" value="1" defaultChecked={c.trialMode} /> Trial mode — new employees start with a limited first-day list</label>
          <div className="grid2">
            <label className="col g4 xs">First-day trial size per employee<input className="field" type="number" name="trialLimit" min={1} max={1000} defaultValue={c.trialLimit} /></label>
            <label className="col g4 xs">Daily limit per employee (empty = no limit)<input className="field" type="number" name="dailyLimit" min={1} max={2000} defaultValue={c.dailyLimit ?? ""} /></label>
          </div>
          <label className="check small"><input type="checkbox" name="assignmentsPaused" value="1" defaultChecked={c.assignmentsPaused} /> Pause new assignments for this campaign</label>
        </ActionForm>
      </section>
      <section className="card col g8">
        <span className="b">Divide evenly</span>
        <p className="xs muted" style={{ margin: 0 }}>Splits the ready businesses between the employees you tick, keeping each city together. With &ldquo;{c.trialLimit} each&rdquo; the rest stays unassigned until you release more. Nobody ever gets a business another employee already has.</p>
        <ActionForm action={divideAction} submitLabel="Assign" buttonClass="btn sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>{active.map((e) => <label key={e.id} className="check small"><input type="checkbox" name="employees" value={e.id} defaultChecked /> {e.employeeNo} {e.firstName} {e.lastName}</label>)}</div>
          {!active.length && <p className="xs muted">Add employees first.</p>}
          <div className="grid2">
            <label className="col g4 xs">How many<select className="field" name="mode" defaultValue="per"><option value="per">A set number each</option><option value="all">Everything that&apos;s ready, split evenly</option></select></label>
            <label className="col g4 xs">Number each<input className="field" type="number" name="per" min={1} max={2000} defaultValue={c.trialLimit} /></label>
          </div>
          <label className="check small"><input type="checkbox" name="useCities" value="1" defaultChecked /> Use each employee&apos;s assigned cities when they have them</label>
        </ActionForm>
      </section>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card col g8">
          <span className="b">Assign by area</span>
          <ActionForm action={assignAreaAction} submitLabel="Assign" buttonClass="btn sm">
            <input type="hidden" name="campaignId" value={c.id} />
            <label className="col g4 xs">Employee<select className="field" name="employee" defaultValue=""><option value="">Choose…</option>{active.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select></label>
            <label className="col g4 xs">City<select className="field" name="city" defaultValue=""><option value="">Any</option>{opt(places.cities)}</select></label>
            <label className="col g4 xs">ZIP<select className="field" name="zip" defaultValue=""><option value="">Any</option>{opt(places.zips)}</select></label>
            <label className="col g4 xs">County<select className="field" name="county" defaultValue=""><option value="">Any</option>{opt(places.counties)}</select></label>
            <label className="col g4 xs">How many<input className="field" type="number" name="count" min={1} max={2000} defaultValue={25} /></label>
          </ActionForm>
        </section>
        <section className="card col g8">
          <span className="b">Move unfinished businesses</span>
          <p className="xs muted" style={{ margin: 0 }}>Moves every business on someone&apos;s list that has no call report yet. Their follow-ups go with them. Reports already saved stay with the person who made them.</p>
          <ActionForm action={reassignAction} submitLabel="Move" buttonClass="btn sm">
            <label className="col g4 xs">From<select className="field" name="from" defaultValue=""><option value="">Choose…</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select></label>
            <label className="col g4 xs">To<select className="field" name="to" defaultValue=""><option value="">Back to unassigned</option>{active.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select></label>
          </ActionForm>
          <span className="xs muted">To move or remove single businesses, tick them in the Business Directory.</span>
        </section>
      </div>
      <section className="card row" style={{ flexWrap: "wrap", gap: 12 }}>
        <span className="b small">Download:</span>
        <a className="link xs" href="/api/admin/co/export?type=trial">First-day trial assignments</a>
        <a className="link xs" href="/api/admin/co/export?type=unassigned">Unassigned businesses</a>
        <a className="link xs" href="/api/admin/co/export?type=completed">Completed assignments</a>
        {emps.map((e) => <a key={e.id} className="link xs" href={`/api/admin/co/export?type=employee&employee=${e.id}`}>{e.firstName}&apos;s list</a>)}
      </section>
    </CoShell>
  );
}
