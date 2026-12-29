"use client";
import { useEffect, useRef, useState } from "react";

type Terms = { version: string; sections: { title: string; body: string }[] };

/**
 * The Classroom Terms in their own scrolling window. Signing unlocks only once they reach the end (owner spec).
 * Print / Download opens the full printable copy.
 */
export function TermsWindow({ terms, riskTitle, onRead }: { terms: Terms; riskTitle: string; onRead: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pct, setPct] = useState(0);
  const done = pct >= 99;
  useEffect(() => { if (done) onRead(); }, [done, onRead]);
  const onScroll = () => {
    const b = box.current; if (!b) return;
    const max = b.scrollHeight - b.clientHeight;
    setPct(max <= 4 ? 100 : Math.min(100, Math.round((b.scrollTop / max) * 100)));
  };
  useEffect(onScroll, []);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row between xs muted"><span>Nearest Terms &amp; Conditions · version {terms.version}</span><span>{done ? "Read to the end" : `${pct}% read`}</span></div>
      <div style={{ height: 6, borderRadius: 3, background: "#1F1F22", overflow: "hidden" }} aria-hidden="true"><div style={{ width: `${pct}%`, height: "100%", background: done ? "#9FD8B8" : "#E3C58A" }} /></div>
      <div ref={box} onScroll={onScroll} tabIndex={0} aria-label="Nearest Classroom Terms and Conditions" style={{ height: "56svh", minHeight: 320, overflowY: "auto", background: "#ECE8E1", color: "#2B2925", borderRadius: 18, padding: "18px 18px 6px" }}>
        <span className="eyebrow" style={{ color: "#55514B" }}>Nearest, LLC · Nearest Classroom</span>
        {terms.sections.map((s, i) => {
          const risk = s.title === riskTitle;
          return (
            <div key={i} style={risk ? { border: "2px solid #0A0A0A", borderRadius: 14, padding: "12px 14px", margin: "12px 0", background: "#FFFDF8" } : { margin: "12px 0" }}>
              {risk && <span className="eyebrow" style={{ color: "#0A0A0A" }}>Section {i + 1}</span>}
              <h3 style={{ margin: "4px 0 6px", fontSize: 15, fontWeight: 700, color: "#0A0A0A" }}>{risk ? "" : `${i + 1}. `}{s.title}</h3>
              {s.body.split(/\n\n+/).map((p, j) => <p key={j} style={{ margin: "0 0 8px", fontSize: 13.5, lineHeight: 1.55 }}>{p}</p>)}
            </div>
          );
        })}
        <p className="xs" style={{ color: "#55514B", margin: "10px 0 12px" }}>End of the Nearest Classroom Terms and Conditions.</p>
      </div>
      <div className="row" style={{ justifyContent: "center", gap: 18 }}>
        <a className="link small" href="/classroom/terms" target="_blank" rel="noreferrer">Print</a>
        <a className="link small" href="/classroom/terms" target="_blank" rel="noreferrer">Download PDF</a>
      </div>
    </div>
  );
}
