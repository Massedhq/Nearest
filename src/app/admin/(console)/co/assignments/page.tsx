import { coPage } from "@/lib/co/page";
import { employeesFor, placesFor, performance } from "@/lib/co/admin";
import { eligibleCount } from "@/lib/co/assign";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveAssignmentRules, divideAction, assignAreaAction, reassignAction, assignPlacesAction, removeEmployeeArea, clearEmployeeAreas, clearAllAreas } from "@/app/admin/co-actions";
import { AreaAssignForm, CoConfirmAction } from "@/components/co/AreaAssignForm";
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
  // What each employee has: saved areas + every city where they hold businesses (owner, 2026-12-21: "it needs to show").
  const holding = (id: string) => board.places.flatMap((p) => p.held.filter((h) => h.id === id).map((h) => ({ key: p.key, n: h.n })));
  const regionTakers = (r: (typeof board.regions)[number]) => [...new Set([r.claimedBy?.name, ...r.places.flatMap((p) => [p.claimedBy?.name, ...p.held.map((h) => h.name)])].filter(Boolean) as string[])];
  const opt = (list: string[]) => list.map((x) => <option key={x} value={x}>{x}</option>);
  return (
    <CoShell active="assignments" title="Call Assignments" campaign={c} campaigns={campaigns} back="/admin/co/assignments">
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        <div className="card" style={{ gap: 4 }}><span className="xs muted">Ready to hand out</span><span className="stat">{eligible}</span><span className="xs muted">Unassigned, has a phone, not confirmed / closed / do-not-contact</span></div>
        {perf.map((p) => <div key={p.e.id} className="card" style={{ gap: 4 }}><span className="xs muted">{p.e.employeeNo} {p.e.firstName}</span><span className="stat">{p.completed} / {p.assigned}</span><span className="xs muted">completed / assigned · {p.remaining} left</span></div>)}
      </div>
      <section className="card col g8" id="areas">
        <span className="b">Who has which area</span>
        <p className="xs muted" style={{ margin: 0 }}>Each employee&apos;s saved areas and every city where they already have businesses. Tap ✕ to take an area off someone — their businesses there that they haven&apos;t called yet go back to unassigned (anything they already called stays with them).</p>
        {active.map((e) => {
          const held = holding(e.id);
          const savedKeys = new Set(e.cities.map((x) => x.toLowerCase()));
          const onlyHeld = held.filter((h) => !savedKeys.has(h.key.toLowerCase()));
          return (
            <div key={e.id} className="card" style={{ gap: 8 }}>
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <span className="b">{e.employeeNo} {e.firstName} {e.lastName}{e.adminUserId ? " (you)" : ""}</span>
                {(e.cities.length > 0 || held.length > 0) && <CoConfirmAction action={clearEmployeeAreas} fields={{ id: e.id }} label={`Clear everything for ${e.firstName}`} ask={`Take every area and every not-yet-called business off ${e.firstName}?`} className="link xs" />}
              </div>
              {!e.cities.length && !held.length && <span className="xs muted">No areas and no businesses yet.</span>}
              {e.cities.length > 0 && (
                <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                  <span className="xs muted">Saved areas:</span>
                  {e.cities.map((a) => <CoConfirmAction key={a} action={removeEmployeeArea} fields={{ id: e.id, area: a }} label={`${areaText([a])} ✕`} ask={`Take ${areaText([a])} off ${e.firstName}?`} />)}
                </div>
              )}
              {onlyHeld.length > 0 && (
                <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                  <span className="xs muted">Has businesses in:</span>
                  {onlyHeld.map((h) => <CoConfirmAction key={h.key} action={removeEmployeeArea} fields={{ id: e.id, area: h.key }} label={`${h.key} · ${h.n} ✕`} ask={`Take ${h.key} off ${e.firstName}?`} />)}
                </div>
              )}
            </div>
          );
        })}
        {!active.length && <span className="xs muted">Add employees first.</span>}
        {active.length > 0 && <CoConfirmAction action={clearAllAreas} fields={{ campaignId: c.id }} label="Start over for everyone" ask="Take every area and every not-yet-called business off every employee?" className="btn ghost sm" />}
        <span className="xs b" style={{ marginTop: 6 }}>By region</span>
        {board.regions.map((r) => {
          const takers = regionTakers(r);
          return (
            <details key={r.id} className="card" style={{ gap: 6 }}>
              <summary className="row" style={{ cursor: "pointer", flexWrap: "wrap", gap: 8 }}>
                <span className="b">{r.label}</span><span className="xs muted">{r.ready} ready of {r.total} · {r.places.length} {r.places.length === 1 ? "city" : "cities"}</span>
                {takers.length ? <span className="tag">Assigned: {takers.join(", ")}</span> : <span className="tag ok">Open</span>}
              </summary>
              <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>City</th><th>County</th><th>Ready</th><th>Total</th><th>Who has it</th></tr></thead><tbody>
                {r.places.map((p) => <tr key={p.key}><td className="b">{p.key}</td><td className="xs">{p.county}</td><td>{p.ready}</td><td>{p.total}</td><td className="xs">{taken(p) || <span className="muted">Open</span>}</td></tr>)}
              </tbody></table></div>
            </details>
          );
        })}
      </section>
      <section className="card col g8">
        <span className="b">Assign by area</span>
        <p className="xs muted" style={{ margin: 0 }}>Choose an employee, then tick as many regions and cities as you like. Cities someone else already has aren&apos;t offered — take them off that person first above.</p>
        <AreaAssignForm action={assignPlacesAction} campaignId={c.id}
          employees={active.map((e) => ({ id: e.id, name: `${e.employeeNo} ${e.firstName} ${e.lastName}`, areas: areaText(e.cities) }))}
          regions={board.regions.map((r) => ({ id: r.id, label: r.label, places: r.places.map((p) => ({ key: p.key, ready: p.ready, claimedBy: p.claimedBy, held: p.held })) }))} />
        <details>
          <summary className="xs" style={{ cursor: "pointer" }}>By ZIP or county instead</summary>
          <ActionForm action={assignAreaAction} submitLabel="Assign" buttonClass="btn sm">
            <input type="hidden" name="campaignId" value={c.id} />
            <label className="col g4 xs">Employee<select className="field" name="employee" defaultValue=""><option value="">Choose…</option>{active.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select></label>
            <label className="col g4 xs">ZIP<select className="field" name="zip" defaultValue=""><option value="">Any</option>{opt(places.zips)}</select></label>
            <label className="col g4 xs">County<select className="field" name="county" defaultValue=""><option value="">Any</option>{opt(places.counties)}</select></label>
            <label className="col g4 xs">How many<input className="field" type="number" name="count" min={1} max={2000} required /></label>
          </ActionForm>
          <span className="xs muted">Never hands out a city that&apos;s another employee&apos;s saved area.</span>
        </details>
      </section>
      <section className="card col g8">
        <span className="b">Divide evenly</span>
        <p className="xs muted" style={{ margin: 0 }}>Splits the ready businesses between the employees you tick, keeping each city together. Nobody ever gets a business another employee already has, or a city that&apos;s another employee&apos;s saved area.</p>
        <ActionForm action={divideAction} submitLabel="Assign" buttonClass="btn sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>{active.map((e) => <label key={e.id} className="check small"><input type="checkbox" name="employees" value={e.id} /> {e.employeeNo} {e.firstName} {e.lastName}</label>)}</div>
          {!active.length && <p className="xs muted">Add employees first.</p>}
          <div className="grid2">
            <label className="col g4 xs">How many<select className="field" name="mode" defaultValue=""><option value="" disabled>Choose…</option><option value="per">A set number each</option><option value="all">Everything that&apos;s ready, split evenly</option></select></label>
            <label className="col g4 xs">Number each (for a set number)<input className="field" type="number" name="per" min={1} max={2000} /></label>
          </div>
          <label className="check small"><input type="checkbox" name="useCities" value="1" /> Start with each employee&apos;s saved areas</label>
        </ActionForm>
      </section>
      <section className="card col g8">
        <span className="b">Rules</span>
        <ActionForm action={saveAssignmentRules} submitLabel="Save rules" buttonClass="btn sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <span className="xs muted">These show what&apos;s saved for this campaign right now.</span>
          <label className="check small"><input type="checkbox" name="trialMode" value="1" defaultChecked={c.trialMode} /> Trial mode — new employees start with a limited first-day list</label>
          <div className="grid2">
            <label className="col g4 xs">First-day trial size per employee<input className="field" type="number" name="trialLimit" min={1} max={1000} defaultValue={c.trialLimit} /></label>
            <label className="col g4 xs">Daily limit per employee (empty = no limit)<input className="field" type="number" name="dailyLimit" min={1} max={2000} defaultValue={c.dailyLimit ?? ""} /></label>
          </div>
          <label className="check small"><input type="checkbox" name="assignmentsPaused" value="1" defaultChecked={c.assignmentsPaused} /> Pause new assignments for this campaign</label>
        </ActionForm>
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
        <span className="b small">Who got what:</span>
        <a className="link xs" href="/admin/co/assignments/view?type=trial">First-day trial assignments</a>
        <a className="link xs" href="/admin/co/assignments/view?type=unassigned">Unassigned businesses</a>
        <a className="link xs" href="/admin/co/assignments/view?type=completed">Completed assignments</a>
        {emps.map((e) => <a key={e.id} className="link xs" href={`/admin/co/assignments/view?type=employee&employee=${e.id}`}>{e.firstName}&apos;s list</a>)}
      </section>
    </CoShell>
  );
}
