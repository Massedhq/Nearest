"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";

export type PopupReview = { id: string; rating: number; body: string | null; date: string; media: { id: string; kind: "image" | "video"; url: string }[] };

/**
 * The star rating on a partner page opens the reviews in a pop-up (2026-12-07, owner). The phone's Back button closes it
 * (a history entry is added when it opens), so Back never jumps off the page; ✕, Escape and tapping outside close it too.
 */
export function ReviewsPopup({ avg, count, reviews, name }: { avg: number; count: number; reviews: PopupReview[]; name: string }) {
  const [open, setOpen] = useState(false);
  const pushed = useRef(false);

  const close = useCallback(() => {
    if (pushed.current) { pushed.current = false; history.back(); } // popstate below finishes closing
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

  const show = () => { history.pushState({ nearestPopup: "reviews" }, ""); pushed.current = true; setOpen(true); };
  const stars = (n: number) => <span aria-label={`${n} out of 5`} style={{ color: "#D4B886", letterSpacing: 2 }}>{"★".repeat(n)}<span style={{ opacity: 0.3 }}>{"★".repeat(5 - n)}</span></span>;

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, background: "none", border: 0, color: "#F4F1EA", cursor: "pointer", padding: "6px 8px", minHeight: 44, font: "inherit" }}>
        <span aria-hidden="true" style={{ color: "#D4B886", letterSpacing: 2 }}>★★★★★</span><b>{avg.toFixed(1)}</b>
        <span style={{ color: "#B8B2A7", fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3 }}>({count} review{count === 1 ? "" : "s"})</span>
      </button>
      {open && (
        <div role="presentation" onClick={close} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.72)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div role="dialog" aria-modal="true" aria-label={`Reviews for ${name}`} onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 480, maxHeight: "85dvh", overflowY: "auto", background: "#0B0B0C", color: "#F4F1EA", border: "1px solid #2A2A2E", borderRadius: "20px 20px 0 0", padding: "18px 16px 28px", display: "flex", flexDirection: "column", gap: 14, textAlign: "left" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 11, letterSpacing: 2, color: "#B8B2A7", textTransform: "uppercase", fontWeight: 700 }}>Verified booking reviews</span>
                <span style={{ fontSize: 15 }}>{stars(Math.round(avg))} <b>{avg.toFixed(1)}</b> · {count} review{count === 1 ? "" : "s"}</span>
              </div>
              <button type="button" onClick={close} aria-label="Close reviews" style={{ width: 44, height: 44, borderRadius: 22, border: "1px solid #2A2A2E", background: "#121214", color: "#F4F1EA", fontSize: 18, cursor: "pointer", flex: "none" }}>✕</button>
            </div>
            {reviews.length === 0 && <span style={{ color: "#B8B2A7", fontSize: 14 }}>No reviews to show yet.</span>}
            {reviews.map((r) => (
              <div key={r.id} style={{ background: "#121214", border: "1px solid #2A2A2E", borderRadius: 14, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>{stars(r.rating)}<span style={{ fontSize: 12, color: "#B8B2A7" }}>{r.date}</span></div>
                {r.body && <span style={{ fontSize: 14, color: "#D9D4CA", lineHeight: 1.5 }}>{r.body}</span>}
                {r.media.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                    {r.media.map((m) => m.kind === "video"
                      ? <video key={m.id} src={m.url} controls playsInline preload="metadata" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 10, background: "#111" }} />
                      : <img key={m.id} src={m.url} alt="From this appointment" loading="lazy" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 10 }} />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
