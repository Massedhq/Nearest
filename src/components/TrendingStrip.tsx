"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Pro = { id: string; name: string; business: string | null; photo: string | null; city: string | null; slug: string | null };
type Item = { key: string; kind: "booked" | "social"; title: string; category: string | null; photo: string; count: number; rising: boolean; risePct: number | null; source: string | null; pros: Pro[] };

const SRC: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", pinterest: "Pinterest", facebook: "Facebook", other: "social media" };

/**
 * "Trending now" (2026-12-29, owner mockup): a strip that slides slowly right to left in a loop. A finger on it stops
 * it; it starts again when they let go. Reduced-motion phones get a strip they swipe themselves. Tapping a style
 * opens a sheet with professionals who do it. `bookHref` = where Book goes when the viewer can't book yet (signed out).
 */
export function TrendingStrip({ items, bookHref, bookLabel = "Book" }: { items: Item[]; bookHref?: string; bookLabel?: string }) {
  const [open, setOpen] = useState<Item | null>(null);
  const [paused, setPaused] = useState(false);
  const pushed = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onPop = () => { pushed.current = false; setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);

  if (items.length === 0) return null;
  const show = (it: Item) => { history.pushState({ nearestPopup: "trend" }, ""); pushed.current = true; setOpen(it); };
  function close() { if (pushed.current) { pushed.current = false; history.back(); } else setOpen(null); }
  // Short lists repeat so the loop never shows a gap.
  const loop = items.length < 6 ? [...items, ...items, ...items] : items;
  const secs = Math.max(24, loop.length * 4);
  const booked = items.filter((x) => x.kind === "booked");
  const rank = (it: Item) => booked.indexOf(it) + 1;

  return (
    <div className="trend">
      <div className="trend-h">
        <span className="trend-live"><i />Trending now</span>
        <div className="disp" style={{ fontSize: 22 }}>Styles everyone&apos;s booking</div>
      </div>
      <div className="trend-m" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerCancel={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
        <div className="trend-t" style={{ animationDuration: `${secs}s`, animationPlayState: paused ? "paused" : "running" }}>
          {[0, 1].map((copy) => loop.map((it, i) => (
            <button key={`${copy}-${i}-${it.key}`} type="button" className="trend-tile" onClick={() => show(it)} aria-hidden={copy === 1 ? true : undefined} tabIndex={copy === 1 ? -1 : 0} aria-label={`${it.title} — see who does it`}>
              <span className="trend-ph">
                <img src={it.photo} alt="" loading="lazy" />
                {it.kind === "booked" && <span className="trend-rank">#{rank(it)}</span>}
                {it.rising && <span className="trend-up">↑ Rising</span>}
                {it.kind === "social" && <span className="trend-soc">Trending on {SRC[it.source ?? "other"] ?? "social media"}</span>}
              </span>
              <span className="trend-n">{it.title}</span>
              <span className="trend-s">{[it.category, it.kind === "booked" ? `${it.count} booked this week` : "Added by Nearest"].filter(Boolean).join(" · ")}</span>
            </button>
          )))}
        </div>
      </div>

      {open && (
        <div className="trend-dim" onClick={close} role="presentation">
          <div className="trend-sheet" role="dialog" aria-modal="true" aria-label={open.title} onClick={(e) => e.stopPropagation()}>
            <div className="row between" style={{ marginBottom: 8 }}><span className="trend-grab" /><button type="button" className="link small" onClick={close} aria-label="Close">Close</button></div>
            <div className="trend-hero"><img src={open.photo} alt={open.title} />
              <span className="trend-tag">{open.kind === "social" ? `Trending on ${SRC[open.source ?? "other"] ?? "social media"}` : `#${rank(open)} trending`}{open.category ? ` · ${open.category}` : ""}</span>
            </div>
            <div className="disp" style={{ fontSize: 24, margin: "12px 0 4px" }}>{open.title}</div>
            {open.kind === "booked" && (
              <div className="row" style={{ gap: 8, margin: "8px 0 12px" }}>
                <div className="trend-stat"><b>{open.count}</b><span className="xs muted">booked this week</span></div>
                {open.risePct != null && open.risePct > 0 && <div className="trend-stat"><b>↑ {open.risePct}%</b><span className="xs muted">vs last week</span></div>}
              </div>
            )}
            <span className="eyebrow">{open.pros.length ? "Professionals who do this" : "No one offers this here yet"}</span>
            {open.pros.length === 0 && <span className="small muted">We&apos;re bringing professionals in — check back soon.</span>}
            {open.pros.map((p) => (
              <div key={p.id} className="card row" style={{ gap: 12, alignItems: "center", marginTop: 8 }}>
                {p.photo ? <img src={p.photo} alt="" style={{ width: 48, height: 48, borderRadius: 24, objectFit: "cover", flex: "none" }} /> : <span className="avatar">{p.name.slice(0, 1)}</span>}
                <span className="grow" style={{ minWidth: 0 }}><span className="b" style={{ display: "block" }}>{p.business || p.name}</span><span className="xs muted">{[p.business ? p.name : null, p.city].filter(Boolean).join(" · ")}</span></span>
                <Link className="btn sm" style={{ width: "auto" }} href={bookHref ?? `/p/${p.id}`}>{bookLabel}</Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
