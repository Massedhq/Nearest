"use client";
import { useState } from "react";

/** The professional's own Yes/No questions on a consent form (each gets a "tell us more" box when the client says Yes). */
export function ExtraQuestions({ initial, max }: { initial: string[]; max: number }) {
  const [rows, setRows] = useState<string[]>(initial.length ? initial : []);
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="small b">My own questions</span>
      {rows.map((r, i) => (
        <div key={i} className="row" style={{ gap: 8 }}>
          <input className="field" name="extra" defaultValue={r} maxLength={200} placeholder="Have you had a facial in the last 2 weeks?" style={{ flex: 1 }} />
          <button type="button" className="link small" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      {rows.length < max && <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setRows([...rows, ""])}>+ Add a question</button>}
    </div>
  );
}
