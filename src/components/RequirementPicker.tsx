"use client";
import { useState } from "react";

type Row = { id: number; text: string; on: boolean; preset: boolean };

/**
 * Model Call requirements (2026-12-23, owner): tick the ready-made ones, edit or add your own as more check boxes
 * ("+ Add a requirement"). Every ticked box is sent as a "requirements" field.
 */
export function RequirementPicker({ presets, saved }: { presets: string[]; saved: string[] }) {
  const custom = saved.filter((r) => !presets.includes(r));
  const [rows, setRows] = useState<Row[]>([
    ...presets.map((t, i) => ({ id: i, text: t, on: saved.includes(t), preset: true })),
    ...custom.map((t, i) => ({ id: presets.length + i, text: t, on: true, preset: false })),
  ]);
  const set = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="lbl">Requirements</span>
      {rows.map((r) => (
        <div key={r.id} className="row" style={{ gap: 8, alignItems: "center" }}>
          <label className="check" style={{ flex: r.preset ? 1 : "none", margin: 0 }}>
            <input type="checkbox" checked={r.on} onChange={(e) => set(r.id, { on: e.target.checked })} aria-label={r.preset ? undefined : "Use this requirement"} />
            {r.preset && r.text}
          </label>
          {!r.preset && <>
            <input value={r.text} onChange={(e) => set(r.id, { text: e.target.value.slice(0, 120) })} placeholder="Type your requirement" aria-label="Your requirement" style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn ghost sm" style={{ width: "auto" }} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} aria-label="Remove this requirement">Remove</button>
          </>}
          {r.on && r.text.trim() && <input type="hidden" name="requirements" value={r.text.trim()} />}
        </div>
      ))}
      <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start", width: "auto" }} disabled={rows.filter((r) => r.on).length >= 15}
        onClick={() => setRows((rs) => [...rs, { id: Date.now(), text: "", on: true, preset: false }])}>+ Add a requirement</button>
      <span className="xs muted">Tick what applies. Add your own as many boxes as you need (up to 15 ticked).</span>
    </div>
  );
}
