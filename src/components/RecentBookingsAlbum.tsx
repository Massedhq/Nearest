"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

export type AlbumItem = { id: string; kind: "image" | "video"; url: string; service: string; at: string; group: string; bookHref: string | null; bookLabel?: string | null };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });

/** One album card on the page → pop-up album (filter by service, grouped by booking) → full-size swipe viewer. */
export function RecentBookingsAlbum({ items, accent, title }: { items: AlbumItem[]; accent: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [view, setView] = useState<number | null>(null); // index into `shown`
  const pushed = useRef(0);

  const services = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) m.set(it.service, (m.get(it.service) ?? 0) + 1);
    return [...m.entries()];
  }, [items]);
  const shown = filter === "all" ? items : items.filter((i) => i.service === filter);
  const groups = useMemo(() => {
    const g: { key: string; service: string; at: string; bookHref: string | null; bookLabel: string | null; list: { item: AlbumItem; idx: number }[] }[] = [];
    shown.forEach((item, idx) => {
      let cur = g.find((x) => x.key === item.group);
      if (!cur) { cur = { key: item.group, service: item.service, at: item.at, bookHref: item.bookHref, bookLabel: item.bookLabel ?? null, list: [] }; g.push(cur); }
      cur.list.push({ item, idx });
    });
    return g;
  }, [shown]);

  // The phone's Back button closes the viewer, then the album — never leaves the page.
  function push(tag: string) { history.pushState({ nearestPopup: tag }, ""); pushed.current += 1; }
  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      pushed.current = Math.max(0, pushed.current - 1);
      setView((v) => { if (v !== null) return null; setOpen(false); return v; });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") history.back();
      if (e.key === "ArrowRight") setView((v) => (v === null ? v : (v + 1) % shown.length));
      if (e.key === "ArrowLeft") setView((v) => (v === null ? v : (v - 1 + shown.length) % shown.length));
    };
    window.addEventListener("popstate", onPop); window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, shown.length]);

  const touch = useRef<number | null>(null);
  // "See services to book" points at a spot on this same page: close the album first, then scroll there.
  function jump(e: React.MouseEvent, href: string) {
    if (!href.startsWith("#")) return;
    e.preventDefault();
    const n = pushed.current;
    pushed.current = 0; setView(null); setOpen(false);
    if (n) history.go(-n);
    setTimeout(() => document.querySelector(href)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  }
  if (!items.length) return null;
  const cover = items.find((i) => i.kind === "image") ?? items[0];
  const side = items.filter((i) => i !== cover).slice(0, 2);
  const more = items.length - 1 - side.length;
  const tile = (it: AlbumItem, style: React.CSSProperties) => it.kind === "video"
    ? <div style={{ ...style, position: "relative", background: "#111" }}><video src={it.url} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /><span aria-hidden="true" style={{ position: "absolute", left: 6, bottom: 6, fontSize: 11, background: "rgba(0,0,0,.65)", color: "#fff", borderRadius: 999, padding: "2px 7px" }}>▶ Video</span></div>
    : <img src={it.url} alt={`${it.service} from a recent booking`} loading="lazy" style={{ ...style, objectFit: "cover", display: "block" }} />;

  const openAlbum = () => { push("album"); setFilter("all"); setView(null); setOpen(true); };
  const v = view !== null ? shown[view] : null;

  return (
    <>
      <button type="button" onClick={openAlbum} aria-label={`Open ${title}, ${items.length} photos`}
        style={{ all: "unset", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8, background: "#1a1a1a", borderRadius: 14, padding: 10, maxWidth: 420, width: "100%", boxSizing: "border-box" }}>
        <div style={{ display: "grid", gridTemplateColumns: side.length ? "2fr 1fr" : "1fr", gridTemplateRows: "1fr 1fr", gap: 4, height: 170, borderRadius: 10, overflow: "hidden" }}>
          {tile(cover, { width: "100%", height: "100%", gridRow: "span 2" })}
          {side.map((s, i) => (
            <div key={s.id} style={{ position: "relative", overflow: "hidden", gridRow: side.length === 1 ? "span 2" : undefined }}>
              {tile(s, { width: "100%", height: "100%" })}
              {i === side.length - 1 && more > 0 && <span style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.55)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 18 }}>+{more}</span>}
            </div>
          ))}
        </div>
        <span style={{ fontWeight: 700, fontSize: 15, color: "#F5F3ED" }}>{title}</span>
        <span style={{ fontSize: 12, color: "#b3b3b3" }}>{items.length} {items.length === 1 ? "photo" : "photos & videos"} · {services.length} {services.length === 1 ? "service" : "services"} · updated {day(items[0].at)}</span>
        <span style={{ background: accent, color: "#1b1b1b", borderRadius: 10, textAlign: "center", fontWeight: 700, fontSize: 13, padding: "8px 0" }}>Open album</span>
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) history.back(); }}
          style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,.7)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0b0b0b", color: "#F5F3ED", width: "100%", maxWidth: 560, maxHeight: "92vh", overflowY: "auto", borderRadius: "18px 18px 0 0", padding: "16px 16px calc(20px + env(safe-area-inset-bottom,0px))", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 16 }}>{title.replace(/ album$/, "")}</b>
              <button type="button" onClick={() => history.back()} aria-label="Close" style={{ background: "none", border: 0, color: "#F5F3ED", fontSize: 20, cursor: "pointer" }}>✕</button>
            </div>
            {services.length > 1 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[["all", items.length] as [string, number], ...services].map(([name, n]) => {
                  const on = filter === name;
                  return <button key={name} type="button" onClick={() => setFilter(name)} style={{ fontSize: 12, borderRadius: 999, padding: "4px 10px", cursor: "pointer", border: on ? 0 : "0.5px solid #555", background: on ? accent : "transparent", color: on ? "#1b1b1b" : "#F5F3ED", fontWeight: on ? 700 : 500 }}>{name === "all" ? "All" : name} {n}</button>;
                })}
              </div>
            )}
            {groups.map((g) => (
              <div key={g.key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: 12, color: "#b3b3b3" }}>{g.service} · {day(g.at)}</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 4 }}>
                  {g.list.map(({ item, idx }) => (
                    <button key={item.id} type="button" onClick={() => { push("photo"); setView(idx); }} aria-label={`View ${item.service} ${item.kind}`}
                      style={{ all: "unset", cursor: "pointer", aspectRatio: "1", borderRadius: 6, overflow: "hidden" }}>
                      {tile(item, { width: "100%", height: "100%" })}
                    </button>
                  ))}
                </div>
                {g.bookHref && <Link href={g.bookHref} onClick={(e) => jump(e, g.bookHref!)} style={{ border: `1px solid ${accent}`, color: accent, borderRadius: 10, textAlign: "center", fontWeight: 700, fontSize: 13, padding: "7px 0", textDecoration: "none" }}>{g.bookLabel ?? `Book ${g.service}`}</Link>}
              </div>
            ))}
            <span style={{ fontSize: 11, color: "#8a8a8a" }}>Tap a photo to see it full size and swipe.</span>
          </div>
        </div>
      )}

      {open && v && (
        <div role="dialog" aria-modal="true" aria-label={`${v.service} photo`}
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(dx) > 40) setView((x) => x === null ? x : (x + (dx < 0 ? 1 : -1) + shown.length) % shown.length); }}
          style={{ position: "fixed", inset: 0, zIndex: 80, background: "#000", display: "flex", flexDirection: "column", padding: "calc(12px + env(safe-area-inset-top,0px)) 12px calc(16px + env(safe-area-inset-bottom,0px))", gap: 10, color: "#F5F3ED" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13 }}><b>{v.service}</b> · {day(v.at)} · {view! + 1} of {shown.length}</span>
            <button type="button" onClick={() => history.back()} aria-label="Close" style={{ background: "none", border: 0, color: "#F5F3ED", fontSize: 20, cursor: "pointer" }}>✕</button>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 0 }}>
            {v.kind === "video"
              ? <video key={v.id} src={v.url} controls playsInline autoPlay style={{ maxWidth: "100%", maxHeight: "100%" }} />
              : <img key={v.id} src={v.url} alt={`${v.service} from a recent booking`} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: v.bookHref ? "1fr 2fr 1fr" : "1fr 1fr", gap: 8 }}>
            <button type="button" onClick={() => setView((x) => x === null ? x : (x - 1 + shown.length) % shown.length)} style={{ background: "#1a1a1a", color: "#F5F3ED", border: 0, borderRadius: 10, padding: "9px 0", cursor: "pointer" }}>‹ Prev</button>
            {v.bookHref && <Link href={v.bookHref} onClick={(e) => jump(e, v.bookHref!)} style={{ background: accent, color: "#1b1b1b", borderRadius: 10, textAlign: "center", fontWeight: 700, padding: "9px 0", textDecoration: "none" }}>{v.bookLabel ?? `Book ${v.service}`}</Link>}
            <button type="button" onClick={() => setView((x) => x === null ? x : (x + 1) % shown.length)} style={{ background: "#1a1a1a", color: "#F5F3ED", border: 0, borderRadius: 10, padding: "9px 0", cursor: "pointer" }}>Next ›</button>
          </div>
        </div>
      )}
    </>
  );
}
