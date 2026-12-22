"use client";
import { useState } from "react";

/** Two (or more) phone scripts side by side as tabs — the caller opens whichever one they like. */
export function ScriptTabs({ tabs }: { tabs: { label: string; body: React.ReactNode }[] }) {
  const [on, setOn] = useState(0);
  return (
    <>
      <div className="cotabs" role="tablist" aria-label="Phone scripts">
        {tabs.map((t, i) => (
          <button key={t.label} type="button" role="tab" aria-selected={on === i} className={on === i ? "cotab on" : "cotab"} onClick={() => setOn(i)}>{t.label}</button>
        ))}
      </div>
      {tabs.map((t, i) => <div key={t.label} role="tabpanel" hidden={on !== i} style={{ display: on === i ? "flex" : "none", flexDirection: "column", gap: 8 }}>{t.body}</div>)}
    </>
  );
}
