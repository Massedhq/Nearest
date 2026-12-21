import { coPage } from "@/lib/co/page";
import { employeesFor, placesFor, performance } from "@/lib/co/admin";
import { eligibleCount } from "@/lib/co/assign";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveAssignmentRules, divideAction, assignAreaAction, reassignAction, assignPlacesAction, removeEmployeeArea } from "@/app/admin/co-actions";
import { areaBoard, areaText } from "@/lib/co/areas";

export const metadata = { title: "Call Assignments" };
export const dynamic = "force-dynamic";

export default async function Assignments() {
  const { campaign: c, campaigns } = await coPage();
  const [emps, places, eligible, perf] = await Promise.all([employeesFor(c.id), placesFor(c.id), eligibleCount(c.id), performance(c.id)]);
  const board = await areaBoard(c.id, emps);
  const taken = (p: { claimedBy: { name: string } | null; held: { name: string; n: number }[] }) =>
    [p.claimedBy ? `${p.claimedBy.name}'s area` : "", ...p.held.map((h) => `${h.name} has ${h.n}`)].filter(Boolean).join(" · ");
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
          <label className="check small"><input type="checkbox" name="useCities" value="1" defaultChecked /> Use each employee&apos;s saved areas when they have them (nobody gets another employee&apos;s area)</label>
        </ActionForm>
      </section>
      <section className="card col g8" id="areas">
        <span className="b">Who has which area</span>
        <p className="xs muted" style={{ margin: 0 }}>Every region and city in this campaign: how many are ready to hand out, whose area it is, and who already has businesses there. Dallas is split into North, East and South by ZIP.</p>
        {active.some((e) => e.cities.length) && (
          <div className="col g4">
            {active.filter((e) => e.cities.length).map((e) => (
              <div key={e.id} className="row small" style={{ flexWrap: "wrap", gap: 6 }}>
                <span className="b">{e.employeeNo} {e.firstName}:</span>
                {e.cities.map((a) => (
                  <ActionForm key={a} action={removeEmployeeArea} submitLabel={`${areaText([a])} ✕`} buttonClass="chip">
                    <input type="hidden" name="id" value={e.id} /><input type="hidden" name="area" value={a} />
                  </ActionForm>
                ))}
              </div>
            ))}
            <span className="xs muted">Tap an area to take it off that employee. Businesses already on their list stay with them.</span>
          </div>
        )}
        {board.regions.map((r) => (
          <details key={r.id} className="card" style={{ gap: 6 }}>
            <summary className="row" style={{ cursor: "pointer", flexWrap: "wrap", gap: 8 }}>
              <span className="b">{r.label}</span><span className="xs muted">{r.ready} ready of {r.total} · {r.places.length} {r.places.length === 1 ? "city" : "cities"}</span>
              {r.claimedBy && <span className="tag">{r.claimedBy.name}&apos;s area</span>}
            </summary>
            <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>City</th><th>County</th><th>Ready</th><th>Total</th><th>Who has it</th></tr></thead><tbody>
              {r.places.map((p) => <tr key={p.key}><td className="b">{p.key}</td><td className="xs">{p.county}</td><td>{p.ready}</td><td>{p.total}</td><td className="xs">{taken(p) || <span className="muted">Nobody yet</span>}</td></tr>)}
            </tbody></table></div>
          </details>
        ))}
      </section>
      <section className="card col g8">
        <span className="b">Assign by area</span>
        <p className="xs muted" style={{ margin: 0 }}>Pick one employee, then tick as many regions and cities as you like. Anything that&apos;s already another employee&apos;s area — or where someone already has businesses — is refused so work isn&apos;t doubled up, unless you tick Share.</p>
        <ActionForm action={assignPlacesAction} submitLabel="Assign" buttonClass="btn sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <label className="col g4 xs">Employee<select className="field" name="employee" defaultValue=""><option value="">Choose…</option>{active.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName} {e.lastName}{e.cities.length ? ` — ${areaText(e.cities)}` : ""}</option>)}</select></label>
          <span className="xs b">Whole regions</span>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            {board.regions.map((r) => (
              <label key={r.id} className="check small"><input type="checkbox" name="regions" value={r.id} /> {r.label} <span className="xs muted">({r.ready} ready{r.claimedBy ? ` · ${r.claimedBy.name}'s area` : ""})</span></label>
            ))}
          </div>
          <span className="xs b">Or single cities</span>
          {board.regions.map((r) => (
            <details key={r.id}>
              <summary className="small" style={{ cursor: "pointer" }}>{r.label} <span className="xs muted">({r.places.length})</span></summary>
              <div className="col g4" style={{ padding: "6px 0 6px 6px" }}>
                {r.places.map((p) => (
                  <label key={p.key} className="check small"><input type="checkbox" name="places" value={p.key} /> {p.key} <span className="xs muted">— {p.ready} ready{taken(p) ? ` · ${taken(p)}` : ""}</span></label>
                ))}
              </div>
            </details>
          ))}
          <label className="col g4 xs">How many (leave empty for everything ready in those areas)<input className="field" type="number" name="count" min={1} max={5000} /></label>
          <label className="check small"><input type="checkbox" name="save" value="1" defaultChecked /> Save these as this employee&apos;s areas (Release more and Divide evenly then use them, and nobody else gets them)</label>
          <label className="check small"><input type="checkbox" name="share" value="1" /> Share these places anyway (two employees working the same area)</label>
        </ActionForm>
        <details>
          <summary className="xs" style={{ cursor: "pointer" }}>By ZIP or county instead</summary>
          <ActionForm action={assignAreaAction} submitLabel="Assign" buttonClass="btn sm">
            <input type="hidden" name="campaignId" value={c.id} />
            <label className="col g4 xs">Employee<select className="field" name="employee" defaultValue=""><option value="">Choose…</option>{active.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select></label>
            <label className="col g4 xs">ZIP<select className="field" name="zip" defaultValue=""><option value="">Any</option>{opt(places.zips)}</select></label>
            <label className="col g4 xs">County<select className="field" name="county" defaultValue=""><option value="">Any</option>{opt(places.counties)}</select></label>
            <label className="col g4 xs">How many<input className="field" type="number" name="count" min={1} max={2000} defaultValue={25} /></label>
          </ActionForm>
        </details>
      </section>
      <div className="grid2" style={{ alignItems: "start" }}>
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
