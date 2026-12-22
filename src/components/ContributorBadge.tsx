"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Community Contributor badge (2026-12-22, owner). A pearl pill with an emerald seal under the professional's name;
 * tapping it opens a short explanation. The phone's Back button closes the panel (a history entry is added when it
 * opens), and ✕/Close, Escape and tapping outside close it too.
 */
export function ContributorBadge({ name, earned, align = "start" }: { name: string; earned: string; align?: "start" | "center" }) {
  const [open, setOpen] = useState(false);
  const pushed = useRef(false);

  const close = useCallback(() => {
    if (pushed.current) { pushed.current = false; history.back(); }
    else setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPop = () => { pushed.current = false; setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, close]);

  function show() {
    try { history.pushState({ contributor: true }, ""); pushed.current = true; } catch { pushed.current = false; }
    setOpen(true);
  }

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" aria-label="Community Contributor — what this means"
        style={{ alignSelf: align === "center" ? "center" : "flex-start", display: "inline-flex", alignItems: "center", gap: 7, padding: "5px 12px 5px 5px", borderRadius: 20, border: "none", cursor: "pointer",
          background: "linear-gradient(180deg,#F4EFE4,#E6DECD)", color: "#123D2F", fontSize: 12.5, fontWeight: 700, letterSpacing: ".01em", fontFamily: "inherit",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,.7), 0 1px 2px rgba(0,0,0,.4)" }}>
        <Seal size={22} />
        Community Contributor
      </button>
      {open && (
        <div role="presentation" onClick={close} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div role="dialog" aria-modal="true" aria-label="Community Contributor" onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 480, background: "#161616", color: "#F2EEE6", borderRadius: "26px 26px 0 0", padding: "14px 24px calc(28px + env(safe-area-inset-bottom))", boxShadow: "0 -20px 40px rgba(0,0,0,.6)", textAlign: "center" }}>
            <div style={{ width: 40, height: 5, borderRadius: 3, background: "#3A3A3A", margin: "0 auto 18px" }} />
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><Seal size={86} big /></div>
            <h2 style={{ margin: 0, fontFamily: "var(--font-display), Georgia, serif", fontWeight: 500, fontSize: 25 }}>Community Contributor</h2>
            <p style={{ color: "#CFC9BD", fontSize: 14, lineHeight: 1.55, margin: "10px 6px 18px" }}>
              {name} has given a free service to a Nearest student. Community Contributors are recognized for giving back to the students they serve.
            </p>
            <div style={{ borderTop: "1px solid #2A2A2A", paddingTop: 14, color: "#9B968C", fontSize: 12.5 }}>Earned {earned}</div>
            <button type="button" onClick={close} style={{ width: "100%", marginTop: 18, padding: 13, borderRadius: 30, border: "none", background: "#F2EEE6", color: "#0D0D0D", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}

function Seal({ size, big = false }: { size: number; big?: boolean }) {
  const icon = big ? 40 : 13;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size / 2, display: "grid", placeItems: "center", flex: "none",
      background: big ? "radial-gradient(circle at 35% 28%,#2F7A5D,#0E3528 72%)" : "radial-gradient(circle at 35% 30%,#2A6B52,#0F3A2C 70%)",
      boxShadow: big ? "inset 0 0 0 3px #CBB98C, inset 0 0 0 6px #0E3528, inset 0 0 0 7px rgba(203,185,140,.55), 0 10px 24px rgba(0,0,0,.5)" : "inset 0 0 0 1.5px #C9B98F" }}>
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="#F2EEE6" strokeWidth={big ? 1.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
        <path d="M9 12.5l2 1.5 3.5-3.5" />
      </svg>
    </span>
  );
}
