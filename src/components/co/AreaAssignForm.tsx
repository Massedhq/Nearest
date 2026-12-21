"use client";
import { useActionState, useEffect, useState } from "react";
import type { FormState } from "@/components/ActionForm";

type Who = { id: string; name: string };
export type AssignPlace = { key: string; ready: number; claimedBy: Who | null; held: (Who & { n: number })[] };
export type AssignRegion = { id: string; label: string; places: AssignPlace[] };
type Action = (prev: FormState, form: FormData) => Promise<FormState>;

/**
 * Assign by area (2026-12-21, owner): nothing is pre-selected. Choose an employee first; then only the regions and
 * cities nobody else has are offered — a place that's another employee's area, or where another employee already
 * has businesses, shows who has it and can't be ticked. The message clears when you change the employee.
 */
export function AreaAssignForm({ action, campaignId, employees, regions }: { action: Action; campaignId: string; employees: (Who & { areas: string })[]; regions: AssignRegion[] }) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  const [emp, setEmp] = useState("");
  const [shown, setShown] = useState<FormState>({});
  useEffect(() => { setShown(state); }, [state]);
  const takenBy = (p: AssignPlace): Who | null => {
    if (p.claimedBy && p.claimedBy.id !== emp) return p.claimedBy;
    return p.held.find((h) => h.id !== emp) ?? null;
  };
  return (
    <form action={run} className="col g8">
      <input type="hidden" name="campaignId" value={campaignId} />
      <label className="col g4 xs">Employee
        <select className="field" name="employee" value={emp} onChange={(e) => { setEmp(e.target.value); setShown({}); }}>
          <option value="">Choose…</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}{e.areas ? ` — ${e.areas}` : ""}</option>)}
        </select>
      </label>
      {!emp ? <span className="xs muted">Choose an employee to see the areas that are still open for them.</span> : (
        <div key={emp} className="col g8">
          <span className="xs b">Whole regions</span>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            {regions.map((r) => {
              const open = r.places.filter((p) => !takenBy(p));
              const takers = [...new Set(r.places.map(takenBy).filter((x): x is Who => !!x).map((w) => w.name))];
              const blocked = !open.length || takers.length > 0;
              return (
                <label key={r.id} className="check small" style={{ opacity: blocked ? 0.55 : 1 }}>
                  <input type="checkbox" name="regions" value={r.id} disabled={blocked} />
                  {r.label} <span className="xs muted">({open.reduce((a, p) => a + p.ready, 0)} ready{takers.length ? ` · part taken by ${takers.join(", ")}` : ""})</span>
                </label>
              );
            })}
          </div>
          <span className="xs muted">A whole region can only be picked when nobody else has any of it. Otherwise pick its open cities below.</span>
          <span className="xs b">Or single cities</span>
          {regions.map((r) => {
            const open = r.places.filter((p) => !takenBy(p));
            const taken = r.places.filter((p) => takenBy(p));
            return (
              <details key={r.id}>
                <summary className="small" style={{ cursor: "pointer" }}>{r.label} <span className="xs muted">({open.length} open{taken.length ? ` · ${taken.length} taken` : ""})</span></summary>
                <div className="col g4" style={{ padding: "6px 0 6px 6px" }}>
                  {open.map((p) => <label key={p.key} className="check small"><input type="checkbox" name="places" value={p.key} /> {p.key} <span className="xs muted">— {p.ready} ready</span></label>)}
                  {!open.length && <span className="xs muted">Every city here is taken.</span>}
                  {taken.length > 0 && <span className="xs muted" style={{ marginTop: 4 }}>Taken: {taken.map((p) => `${p.key} (${takenBy(p)!.name})`).join(", ")}</span>}
                </div>
              </details>
            );
          })}
          <label className="col g4 xs">How many (leave empty for everything ready in what you ticked)<input className="field" type="number" name="count" min={1} max={5000} /></label>
          <label className="check small"><input type="checkbox" name="save" value="1" /> Also save these as this employee&apos;s areas (Release more and Divide evenly then use them, and nobody else is given them)</label>
        </div>
      )}
      {shown.error && <p className="err" role="alert">{shown.error}</p>}
      {shown.ok && <p className="okmsg" role="status">{shown.ok}</p>}
      <button className="btn sm" type="submit" disabled={pending || !emp}>{pending ? "Saving…" : "Assign"}</button>
    </form>
  );
}

/** A one-button form with a Yes / No check before it runs (clear an area, clear an employee, start over). */
export function CoConfirmAction({ action, fields, label, ask, className = "chip" }: { action: Action; fields: Record<string, string>; label: string; ask: string; className?: string }) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  const [sure, setSure] = useState(false);
  return (
    <form action={(f) => { setSure(false); run(f); }} className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {!sure ? <button type="button" className={className} disabled={pending} onClick={() => setSure(true)}>{pending ? "Working…" : label}</button> : (
        <>
          <span className="xs">{ask}</span>
          <button type="submit" className="link xs b" style={{ color: "#F2A38F" }}>Yes</button>
          <button type="button" className="link xs" onClick={() => setSure(false)}>No</button>
        </>
      )}
      {state.error && <span className="xs err">{state.error}</span>}
      {state.ok && <span className="xs" style={{ color: "#9FD8B8" }}>{state.ok}</span>}
    </form>
  );
}
