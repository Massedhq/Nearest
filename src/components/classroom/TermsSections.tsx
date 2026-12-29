"use client";
import { useState } from "react";

/** Terms editor rows: title + body per section, add / remove / move. */
export function TermsSections({ initial }: { initial: { title: string; body: string }[] }) {
  const [rows, setRows] = useState(initial.map((r, i) => ({ ...r, key: i })));
  const [next, setNext] = useState(initial.length);
  const move = (i: number, d: number) => setRows((rs) => { const c = [...rs]; const j = i + d; if (j < 0 || j >= c.length) return rs; [c[i], c[j]] = [c[j], c[i]]; return c; });
  return (
    <div className="col" style={{ gap: 12 }}>
      {rows.map((r, i) => (
        <div key={r.key} className="card" style={{ gap: 8 }}>
          <div className="row between"><span className="eyebrow">Section {i + 1}</span>
            <span className="row" style={{ gap: 10 }}>
              <button type="button" className="link xs" onClick={() => move(i, -1)} disabled={i === 0}>Up</button>
              <button type="button" className="link xs" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>Down</button>
              <button type="button" className="link xs" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>Remove</button>
            </span></div>
          <label className="field"><span>Title</span><input name="title" defaultValue={r.title} /></label>
          <label className="field"><span>Text</span><textarea name="body" defaultValue={r.body} rows={Math.min(14, Math.max(4, Math.ceil(r.body.length / 90)))} /></label>
        </div>
      ))}
      <button type="button" className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} onClick={() => { setRows((rs) => [...rs, { title: "", body: "", key: next }]); setNext(next + 1); }}>+ Add a section</button>
    </div>
  );
}
