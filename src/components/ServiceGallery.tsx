"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";

type Item = { id: string; kind: "image" | "video"; url: string; date: string };

/**
 * A service's photo that opens its gallery (2026-12-07, owner): the service photo first, then the professional's
 * approved photos from earlier bookings of the same service. "+N" shows how many more. Back button / ✕ / Escape /
 * outside tap close it (a history entry is added on open, like the reviews pop-up).
 */
export function ServiceGallery({ cover, name, items, bookHref, accent = "#E8C4C0" }: { cover: string | null; name: string; items: Item[]; bookHref?: string | null; accent?: string }) {
  const [open, setOpen] = useState(false);
  const pushed = useRef(false);
  const all: Item[] = [...(cover ? [{ id: "cover", kind: "image" as const, url: cover, date: "" }] : []), ...items];
  const close = useCallback(() => { if (pushed.current) { pushed.current = false; history.back(); } else setOpen(false); }, []);
  useEffect(() => {
    if (!open) return;
    const onPop = () => { pushed.current = false; setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("popstate", onPop); window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, close]);

  const thumb = cover ?? items.find((i) => i.kind === "image")?.url ?? null;
  const box = { width: 48, height: 48, borderRadius: 8, flex: "none" as const };
  if (!all.length) return <span style={{ ...box, background: "#1C1C1F" }} />;
  const more = all.length - 1;
  return (
    <>
      <button type="button" onClick={() => { history.pushState({ nearestPopup: "gallery" }, ""); pushed.current = true; setOpen(true); }} aria-label={`See ${all.length} photo${all.length === 1 ? "" : "s"} of ${name}`}
        style={{ ...box, position: "relative", padding: 0, border: 0, background: "#1C1C1F", cursor: "pointer", overflow: "hidden" }}>
        {thumb ? <img src={thumb} alt="" style={{ width: 48, height: 48, objectFit: "cover", display: "block" }} /> : null}
        {more > 0 && <span style={{ position: "absolute", right: 2, bottom: 2, background: "rgba(0,0,0,.78)", color: "#fff", fontSize: 10, fontWeight: 800, borderRadius: 6, padding: "1px 5px" }}>+{more}</span>}
      </button>
      {open && (
        <div role="presentation" onClick={close} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.85)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
          <div role="dialog" aria-modal="true" aria-label={`${name} photos`} onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 480, background: "#0B0B0C", color: "#F4F1EA", border: "1px solid #2A2A2E", borderRadius: 20, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", flexDirection: "column" }}><b style={{ fontSize: 16 }}>{name}</b><span style={{ fontSize: 12, color: "#B8B2A7" }}>{all.length} photo{all.length === 1 ? "" : "s"}{items.length ? ` · ${items.length} from recent bookings` : ""} — swipe</span></div>
              <button type="button" onClick={close} aria-label="Close photos" style={{ width: 44, height: 44, borderRadius: 22, border: "1px solid #2A2A2E", background: "#121214", color: "#F4F1EA", fontSize: 18, cursor: "pointer", flex: "none" }}>✕</button>
            </div>
            <div style={{ display: "flex", gap: 8, overflowX: "auto", scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch" }}>
              {all.map((m) => (
                <figure key={m.id} style={{ margin: 0, flex: "0 0 100%", scrollSnapAlign: "center", display: "flex", flexDirection: "column", gap: 4 }}>
                  {m.kind === "video"
                    ? <video src={m.url} controls playsInline preload="metadata" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 12, background: "#111" }} />
                    : <img src={m.url} alt={m.date ? `${name} from a booking on ${m.date}` : name} loading="lazy" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 12 }} />}
                  <figcaption style={{ fontSize: 12, color: "#B8B2A7" }}>{m.date ? `From a booking · ${m.date}` : "Service photo"}</figcaption>
                </figure>
              ))}
            </div>
            {bookHref && <a href={bookHref} style={{ textAlign: "center", background: accent, color: "#0B0B0C", borderRadius: 999, padding: "12px 16px", fontWeight: 800, fontSize: 14, textDecoration: "none" }}>Book {name}</a>}
          </div>
        </div>
      )}
    </>
  );
}
