"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import type { LiveMapData } from "@/lib/live/relay-map";

/**
 * Nearest LIVE, storefront look (2026-12-06, the owner-approved mobile reference): dark header with the Nearest LIVE logo,
 * student hero photo, service photo tiles, perks strip with the "Look Good. Feel Good. Do You." signature, the GRANTED
 * Experience banner with the real metal cards, a big map (full-screen button), Live Activity, Find Your City, three feature
 * cards and the Get Started band. Photos live in /public/live. The logic underneath is unchanged from the 2026-12-05 version:
 * emerald / pearl / gold. Hero with the GRANTED Golden + Black cards, four live stats, then ONE permanent street map
 * (MapLibre + OpenFreeMap, recolored dark emerald) under six pill tabs — All Activity, Golden Cards, Black Card Relay,
 * Student Votes, Community Locations, Open Spots for Pros. Switching tabs only changes the markers, the legend and the
 * section under the map. Tapping a marker opens a city panel under the map (never leaves the page).
 * Real data only (polls /api/live/map every 15 s). Never: card numbers/codes, names, Golden Card clues or undiscovered
 * Golden Cards, "I found a card" or card-registration buttons. Golden and Black Cards are added through the normal
 * account card entry and the relay; voting is the existing /vote flow; professionals join through /pro/sign-up.
 */
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DFW: [number, number] = [-96.95, 32.92];
const TEXAS: [[number, number], [number, number]] = [[-106.7, 25.8], [-93.5, 36.6]];
type Tab = "all" | "gold" | "relay" | "votes" | "places" | "pros";
const TABS: [Tab, string][] = [["all", "All Activity"], ["gold", "Golden Cards"], ["relay", "Black Card Relay"], ["votes", "Student Votes"], ["places", "Community Locations"], ["pros", "Open Spots for Pros"]];
const BOTTOM: [Tab, string, string][] = [
  ["all", "Explore", '<circle cx="12" cy="12" r="7"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>'],
  ["gold", "Gold", '<path d="M12 3l2.2 6.8H21l-5.5 4 2.1 6.7L12 16.4 6.4 20.5l2.1-6.7L3 9.8h6.8z"/>'],
  ["relay", "Relay", '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>'],
  ["votes", "Vote", '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/>'],
  ["places", "Community", '<path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>'],
  ["pros", "For Pros", '<path d="M12 5v14M5 12h14"/>'],
];
const C = { em: "#10271D", em2: "#1C412E", pearl: "#F5F3ED", white: "#FFFDFA", gold: "#D9BD79", black: "#090C0A", sage: "#E3EDE0", blue: "#5B83A6", green: "#2E7D4F", red: "#B3261E" };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "—");
const left = (iso: string | null, now: number) => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "time's up";
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left to pass it` : `${h}h ${m}m left to pass it`;
};
const bare = (city: string | null | undefined) => (city ?? "").replace(/, TX$/, "").trim();
const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && bare(a).toLowerCase() === bare(b).toLowerCase();

function markerEl(html: string, title: string) {
  const d = document.createElement("button");
  d.type = "button";
  d.className = "nl-mk";
  d.setAttribute("aria-label", title);
  d.innerHTML = html;
  return d;
}
const STAR = `<span class="nl-mk-gold"><svg width="16" height="16" viewBox="0 0 24 24" fill="#10271D"><path d="M12 3l2.2 6.8H21l-5.5 4 2.1 6.7L12 16.4 6.4 20.5l2.1-6.7L3 9.8h6.8z"/></svg></span>`;
const BLACK = `<span class="nl-mk-black"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#F5F3ED" stroke-width="1.8"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg></span>`;
const PIN = `<span class="nl-mk-blue"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8"><path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg></span>`;
const PLUS = `<span class="nl-mk-plus">+</span>`;

/** Recolor the street style to the Nearest LIVE look (owner reference 2026-12-06): deep emerald land, gold roads, pearl labels. */
function emerald(m: MLMap) {
  for (const l of m.getStyle().layers ?? []) {
    const id = l.id;
    try {
      if (l.type === "background") m.setPaintProperty(id, "background-color", "#0B1F16");
      else if (l.type === "fill") {
        const c = /water/.test(id) ? "#123A35" : /park|wood|grass|forest|landcover|landuse|golf|cemetery/.test(id) ? "#0F2A1D" : /building/.test(id) ? "#163325" : "#0D2419";
        m.setPaintProperty(id, "fill-color", c);
        m.setPaintProperty(id, "fill-pattern", undefined as unknown as string);
        if (/building/.test(id)) m.setPaintProperty(id, "fill-opacity", 0.5);
      } else if (l.type === "fill-extrusion") m.setLayoutProperty(id, "visibility", "none");
      else if (l.type === "line") {
        const c = /water|river|stream|canal/.test(id) ? "#1F5550" : /motorway|trunk/.test(id) ? "#D9BD79" : /primary|secondary/.test(id) ? "#A8894A" : /boundary|admin/.test(id) ? "#3E6450" : /rail/.test(id) ? "#2C4A3A" : "#5E6E4E";
        m.setPaintProperty(id, "line-color", c);
        if (/casing/.test(id)) m.setPaintProperty(id, "line-opacity", 0.18);
        else if (/motorway|trunk/.test(id)) m.setPaintProperty(id, "line-opacity", 0.85);
        else if (/primary|secondary/.test(id)) m.setPaintProperty(id, "line-opacity", 0.6);
      } else if (l.type === "symbol") {
        if (/poi|shield|oneway|aerialway/.test(id)) { m.setLayoutProperty(id, "visibility", "none"); continue; }
        m.setPaintProperty(id, "text-color", /water/.test(id) ? "#9CC7C0" : "#F5F3ED");
        m.setPaintProperty(id, "text-halo-color", "#0B1F16");
        m.setPaintProperty(id, "text-halo-width", 1.2);
      }
    } catch { /* a layer that doesn't take this property keeps its look */ }
  }
}

/** Numbers that count up gently when they change (none when the visitor prefers reduced motion). */
function Count({ n }: { n: number }) {
  const [v, setV] = useState(n);
  const from = useRef(n);
  useEffect(() => {
    const start = from.current;
    if (start === n || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setV(n); from.current = n; return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 700); setV(Math.round(start + (n - start) * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(step); else from.current = n; };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <>{v.toLocaleString("en-US")}</>;
}

/** "Report this card" — lost, damaged or the tap isn't working (2026-12-04). Goes to Nearest; nothing is public. */
function LostReport({ cardId, label }: { cardId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("lost");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (msg.ok) return <p className="nl-ok">{msg.ok}</p>;
  if (!open) return <button type="button" className="nl-lost" onClick={() => setOpen(true)}>Report this card lost</button>;
  async function send() {
    setBusy(true);
    const r = await fetch("/api/live/lost", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardId, what, note, contact }) }).then((x) => x.json()).catch(() => ({ error: "Couldn't send — try again." }));
    setMsg(r); setBusy(false);
  }
  return (
    <div className="nl-lostbox">
      <b>Report {label}</b>
      <label className="nl-f">What happened?
        <select value={what} onChange={(e) => setWhat(e.target.value)}><option value="lost">It&apos;s lost</option><option value="damaged">It&apos;s damaged</option><option value="not_working">The tap isn&apos;t working</option><option value="other">Something else</option></select>
      </label>
      <label className="nl-f">Anything we should know? (optional)<textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <label className="nl-f">Your email or phone, if we can reach you (optional, private)<input value={contact} maxLength={120} onChange={(e) => setContact(e.target.value)} /></label>
      <button type="button" className="nl-btn" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
      {msg.error && <p className="nl-warn">{msg.error}</p>}
    </div>
  );
}

/** Straight-line miles between two [lng, lat] points (for "nearest pickups" — not driving distance). */
function miles(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLng = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export function LiveMapGL({ initial }: { initial: LiveMapData }) {
  const box = useRef<HTMLDivElement>(null);
  const mapTop = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("all");
  const [region, setRegion] = useState<"DFW" | "Texas">("DFW");
  const [city, setCity] = useState<string | null>(null);
  const [card, setCard] = useState<string>("");
  const [place, setPlace] = useState<string | null>(null);
  const [near, setNear] = useState<{ name: string; point: [number, number] } | null>(null);
  const [proCity, setProCity] = useState<string>("");
  const [proCat, setProCat] = useState<string>("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [full, setFull] = useState(false);
  const [menu, setMenu] = useState(false);
  const [how, setHow] = useState(false);
  const findRef = useRef<HTMLElement>(null);
  const qRef = useRef<HTMLInputElement>(null);

  // The map (one, permanent)
  useEffect(() => {
    let gone = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (gone || !box.current) return;
      const m = new ml.Map({ container: box.current, style: STYLE, center: DFW, zoom: 8.6, attributionControl: { compact: true } });
      m.on("load", () => {
        emerald(m);
        m.addSource("journey", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "journey", type: "line", source: "journey", paint: { "line-color": C.pearl, "line-width": 2.5, "line-dasharray": [2, 2] } });
        setReady(true);
      });
      m.on("error", (e) => { if (!m.loaded() && String((e as { error?: Error }).error?.message ?? "").match(/style|fetch|load/i)) setFailed(true); });
      map.current = m;
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  // Full-screen map: resize the canvas, stop the page behind it from scrolling, Escape closes it
  useEffect(() => {
    const t = setTimeout(() => map.current?.resize(), 60);
    if (!full) return () => clearTimeout(t);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [full]);

  // "Learn How It Works" pop-up: Escape closes, the page behind stays put
  useEffect(() => {
    if (!how) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setHow(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [how]);

  // Live updates + countdown tick
  useEffect(() => {
    const t = setInterval(async () => { try { const r = await fetch("/api/live/map", { cache: "no-store" }); if (r.ok) setData(await r.json()); } catch { /* keep the last data */ } }, 15000);
    const c = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearInterval(t); clearInterval(c); };
  }, []);

  const relayCards = useMemo(() => data.cards.filter((c) => c.state !== "retired"), [data]);
  const selCard = data.cards.find((c) => c.id === card) ?? null;
  const proCities = useMemo(() => data.spots.map((s) => s.city).sort(), [data]);
  const selSpot = data.spots.find((s) => same(s.city, proCity)) ?? null;

  function go(t: Tab) {
    setTab(t); setPlace(null);
    if (t !== "relay") setCard("");
    mapTop.current?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function fly(pt: [number, number] | null, zoom = 11) { if (pt) map.current?.flyTo({ center: pt, zoom }); }

  // Markers for the current view (the map itself never changes)
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      markers.current.forEach((k) => k.remove());
      markers.current = [];
      const add = (pt: [number, number], node: HTMLElement) => markers.current.push(new ml.Marker({ element: node }).setLngLat(pt).addTo(m));
      const all = tab === "all";
      if (all || tab === "pros") {
        for (const s of data.spots) {
          const open = proCat ? s.cats.find((k) => k.name === proCat)?.open ?? 0 : s.open;
          if (open <= 0) continue;
          if (all && !data.votes.some((v) => same(v.city, s.city))) continue; // All Activity: only cities students are voting in
          const n = markerEl(PLUS, `${s.city}: ${open} open spots for professionals`);
          n.onclick = () => { setCity(s.city); setProCity(s.city); if (tab === "pros") fly(s.point, 11); };
          add(s.point, n);
        }
      }
      if (all || tab === "places") for (const p of data.places) {
        const n = markerEl(PIN, p.name);
        n.onclick = () => { setCity(p.city); if (tab === "places") setPlace(p.id); };
        add(p.point, n);
      }
      if (all || tab === "votes") {
        const max = Math.max(1, ...data.votes.map((v) => v.votes));
        for (const v of data.votes) {
          const s = Math.round(26 + 18 * Math.sqrt(v.votes / max));
          const n = markerEl(`<span class="nl-mk-vote" style="width:${s}px;height:${s}px">${v.votes}</span>`, `${v.city}: ${v.votes} student votes`);
          n.onclick = () => setCity(v.city);
          add(v.point, n);
        }
      }
      if (all || tab === "relay") for (const c of relayCards) {
        if (!c.point) continue;
        const n = markerEl(BLACK, `${c.label}, ${c.stateLabel}`);
        n.onclick = () => { if (tab === "relay") setCard(c.id); setCity(bare(c.lastCity ?? c.launchCity)); };
        add(c.point, n);
      }
      if (all || tab === "gold") for (const g of data.golden) {
        if (!g.point) continue;
        const n = markerEl(STAR, `${g.label} collected in ${g.city}`);
        n.onclick = () => setCity(g.city);
        add(g.point, n);
      }
    })();
  }, [tab, data, relayCards, proCat, ready]);

  // The selected Black Card's journey (city to city — not GPS)
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const src = m.getSource("journey") as { setData?: (d: unknown) => void } | undefined;
    const pts = tab === "relay" && selCard ? selCard.journey.map((j) => j.point).filter((p): p is [number, number] => !!p) : [];
    src?.setData?.({ type: "FeatureCollection", features: pts.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } }] : [] });
    if (pts.length > 1) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 70, maxZoom: 11 }); }
    else if (tab === "relay" && selCard?.point) m.flyTo({ center: selCard.point, zoom: Math.max(m.getZoom(), 10) });
  }, [selCard, tab, ready]);

  function setArea(r: "DFW" | "Texas") {
    setRegion(r);
    if (r === "DFW") map.current?.flyTo({ center: DFW, zoom: 8.6 }); else map.current?.fitBounds(TEXAS, { padding: 20 });
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setMsg("");
    const r = await fetch(`/api/live/where?q=${encodeURIComponent(q)}`);
    const j = await r.json();
    if (!r.ok) { setMsg(j.error ?? "We couldn't find that city or ZIP."); return; }
    map.current?.flyTo({ center: j.point, zoom: j.zoom });
    setNear({ name: j.name, point: j.point });
    const hit = [...data.spots.map((s) => s.city), ...data.votes.map((v) => v.city)].find((c) => same(c, String(j.name).split(",")[0]));
    setCity(hit ?? bare(String(j.name).split(",")[0]));
    if (hit) setProCity(hit);
  }

  // City panel numbers
  const cityInfo = useMemo(() => {
    if (!city) return null;
    const v = data.votes.find((x) => same(x.city, city));
    const gold = data.golden.filter((g) => same(g.city, city));
    const relay = data.cards.filter((c) => c.journey.some((j) => same(j.city, city)));
    const places = data.places.filter((p) => same(p.city, city));
    const spot = data.spots.find((s) => same(s.city, city));
    return { v, gold, relay, places, spot };
  }, [city, data]);

  const ways = data.voteWays;
  const topCities = data.votes.slice(0, 8);
  const maxCity = Math.max(1, ...topCities.map((v) => v.votes));
  const goldLeft = data.totals.goldenTotal - data.totals.goldenCollected;
  const legend: Record<Tab, [string, string][]> = {
    all: [["gold", "Golden Card collected"], ["black", "Black Card relay"], ["vote", "Student votes"], ["blue", "Community location"], ["plus", "Open spots for pros"]],
    gold: [["gold", "Golden Card collected (city of the claim)"]],
    relay: [["black", "Black Card — last confirmed city or the store it's waiting at"]],
    votes: [["vote", "Student votes in that city (cities with 3 or more)"]],
    places: [["blue", "Community location"]],
    pros: [["plus", proCat ? `${proCat}: city with open spots` : "City with open spots for professionals"]],
  };

  const CATS: [string, string][] = [["Nails", "nails"], ["Hair", "hair"], ["Barber", "barber"], ["Makeup", "makeup"], ["Lashes", "lashes"], ["Brows", "brows"], ["Skin", "skin"], ["Wellness", "wellness"]];
  const PERKS: [string, string][] = [
    ["Student-friendly prices", '<path d="M3 12.5V4h8.5l9 9-8.5 8.5z"/><circle cx="7.5" cy="8.5" r="1.4"/>'],
    ["Book for school events", '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>'],
    ["Homecoming, prom, graduation & more", '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5V16c3 2.4 8 2.4 11 0v-4.5M21.5 9.5v5"/>'],
    ["Beauty, wellness & self-care", '<path d="M12 20c-4-1.5-7-5-7-9 2.6 0 5 1.2 7 3.5 2-2.3 4.4-3.5 7-3.5 0 4-3 7.5-7 9z"/><path d="M12 14.5C10.6 11.8 10.6 8 12 4.5c1.4 3.5 1.4 7.3 0 10z"/>'],
    ["Safe & secure platform", '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'],
  ];
  const ICON = (d: string, size = 30) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;

  return (
    <div className={`nl${full ? " nl-isfull" : ""}`}>
      <header className="nl-head">
        <a href="/" aria-label="Nearest home" className="nl-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/nearest-wordmark-pearl.png" alt="Nearest" className="nl-logo" />
          <span className="nl-live"><i aria-hidden="true" />LIVE</span>
        </a>
        <div className="nl-headbtns">
          <button type="button" aria-label="Search a city or ZIP code" onClick={() => { findRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => qRef.current?.focus(), 450); }}>{ICON('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 24)}</button>
          <a href="/sign-in" aria-label="Sign in">{ICON('<circle cx="12" cy="8" r="4"/><path d="M4 20.5c1.4-3.6 4.4-5.5 8-5.5s6.6 1.9 8 5.5"/>', 24)}</a>
          <button type="button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>{ICON(menu ? '<path d="M6 6l12 12M18 6L6 18"/>' : '<path d="M4 7h16M4 12h16M4 17h16"/>', 24)}</button>
        </div>
        {menu && (
          <nav className="nl-menu" aria-label="Menu">
            <a href="/vote">Cast your student vote</a>
            <a href="/sign-up">Create a student account</a>
            <a href="/sign-in">Sign in</a>
            <button type="button" onClick={() => { setMenu(false); go("gold"); }}>Golden Cards</button>
            <button type="button" onClick={() => { setMenu(false); go("relay"); }}>Black Card Relay</button>
            <button type="button" onClick={() => { setMenu(false); go("places"); }}>Community locations</button>
            <a href="/pro/sign-up">For beauty &amp; wellness pros</a>
          </nav>
        )}
      </header>

      <section className="nl-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="nl-hero-img" src="/live/hero-students.webp" alt="Five students smiling together outside on campus" />
        <div className="nl-hero-shade" aria-hidden="true" />
        <div className="nl-hero-in">
          <span className="nl-eyebrow">{data.totals.goldenTotal} GOLDEN CARDS <i aria-hidden="true">|</i> 199 DFW CITIES</span>
          <h1>Student Beauty &amp; Self-Care <em>Made Easy</em></h1>
          <p>Find trusted beauty, grooming and wellness professionals at student-friendly prices — all in one place.</p>
          <a className="nl-goldbtn" href="/vote">Cast Your Student Vote <span aria-hidden="true">→</span></a>
        </div>
      </section>

      <section className="nl-catsec" aria-label="Services">
        <div className="nl-cats">
          {CATS.map(([label, img]) => (
            <figure key={img} className="nl-cat-tile">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/live/cat-${img}.webp`} alt="" loading="lazy" />
              <figcaption>{label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="nl-perks" aria-label="Why Nearest">
        <div className="nl-perks-in">
          <ul>
            {PERKS.map(([t, d]) => <li key={t}><span className="nl-perk-ic">{ICON(d, 34)}</span><span>{t}</span></li>)}
          </ul>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="nl-sig" src="/live/look-good.png" alt="Look Good. Feel Good. Do You." loading="lazy" />
        </div>
      </section>

      <section className="nl-granted">
        <div className="nl-granted-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/live/granted-cards.webp" alt="The Nearest GRANTED Gold Edition and Black Edition cards" className="nl-granted-img" loading="lazy" />
          <div className="nl-granted-copy">
            <h2>The Nearest <span>GRANTED</span> Experience</h2>
            <p>Find the Gold. Follow the Black. Make Your Vote Count.</p>
            <button type="button" className="nl-goldbtn" onClick={() => setHow(true)}>Learn How It Works <span aria-hidden="true">→</span></button>
          </div>
        </div>
      </section>

      <main className="nl-wrap">
        <div ref={mapTop} className="nl-anchor" />
        <div className={`nl-mapcard${full ? " full" : ""}`}>
          <div className="nl-map">
            <div ref={box} style={{ position: "absolute", inset: 0 }} />
            <span className="nl-region">{region === "DFW" ? "DFW LIVE ACTIVITY" : "TEXAS LIVE ACTIVITY"}</span>
            <div className="nl-ctrl">
              <button type="button" aria-label={full ? "Exit full screen" : "Full screen map"} onClick={() => setFull((x) => !x)}>{ICON(full ? '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>' : '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', 18)}</button>
              <button type="button" aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>+</button>
              <button type="button" aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>−</button>
              <button type="button" aria-label="Reset map view" onClick={() => setArea(region)}>{ICON('<circle cx="12" cy="12" r="6"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>', 17)}</button>
            </div>
            {full && (
              <div className="nl-fulltabs">
                {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
              </div>
            )}
            {failed && <div className="nl-fail">The street map couldn&apos;t load right now. Check your connection and refresh the page.</div>}
          </div>
          <div className="nl-legend">
            {legend[tab].map(([k, l]) => <span key={k + l}><i className={`lg-${k}`} />{l}</span>)}
          </div>
        </div>
        <p className="nl-note center">Cities only — never where a person is. Cards aren&apos;t GPS-tracked.</p>

        <section className="nl-box" aria-label="Live activity">
          <h2 className="nl-boxh">Live Activity</h2>
          <div className="nl-stats">
            <div><b><Count n={data.totals.goldenCollected} /> / {data.totals.goldenTotal}</b><span>Golden Cards Collected</span></div>
            <div><b><Count n={data.totals.blackActive} /></b><span>Black Cards in Circulation</span></div>
            <div><b><Count n={data.totals.votes} /></b><span>Total Student Votes</span></div>
            <div><b><Count n={data.totals.citiesReached} /></b><span>Cities Reached</span></div>
          </div>
        </section>

        <section className="nl-box" ref={findRef} aria-label="Find your city">
          <h2 className="nl-boxh">Find Your City</h2>
          <div className="nl-findrow">
            <form onSubmit={search} className="nl-search">
              {ICON('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 18)}
              <input ref={qRef} value={q} onChange={(e) => setQ(e.target.value)} list="nl-cities" placeholder="Search city or ZIP code" aria-label="Search a city or ZIP code" />
              <datalist id="nl-cities">{proCities.map((n) => <option key={n} value={n} />)}</datalist>
              <button type="submit">Search</button>
            </form>
          </div>
          {msg && <p className="nl-note">{msg}</p>}
          <nav className="nl-tabs" aria-label="Nearest LIVE sections">
            {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => go(k)}>{l}</button>)}
          </nav>
        </section>
        {cityInfo && (
          <section className="nl-city" aria-live="polite">
            <div className="nl-city-top"><h3>{city}</h3><button type="button" className="nl-x" aria-label="Close" onClick={() => setCity(null)}>×</button></div>
            <div className="nl-city-grid">
              <div><b>{cityInfo.v?.votes ?? 0}</b><span>Student votes{cityInfo.v?.top.length ? ` · most wanted: ${cityInfo.v.top.join(", ")}` : ""}</span></div>
              <div><b>{cityInfo.gold.length}</b><span>Golden Cards collected</span></div>
              <div><b>{cityInfo.relay.length}</b><span>Black Cards that came through</span></div>
              <div><b>{cityInfo.places.length}</b><span>Community locations</span></div>
              <div><b>{cityInfo.spot?.open ?? 0}</b><span>Open spots for professionals</span></div>
            </div>
            <div className="nl-row">
              {cityInfo.spot && <button type="button" className="nl-btn" onClick={() => { setProCity(cityInfo.spot!.city); go("pros"); }}>See open spots in {cityInfo.spot.city}</button>}
              {cityInfo.relay.length > 0 && <button type="button" className="nl-btn ghost" onClick={() => { setCard(cityInfo.relay[0].id); go("relay"); }}>Follow the Black Card</button>}
              {cityInfo.places.length > 0 && <button type="button" className="nl-btn ghost" onClick={() => go("places")}>Community locations</button>}
            </div>
          </section>
        )}

        {/* ───────── All Activity ───────── */}
        {tab === "all" && (
          <section className="nl-sec">
            <span className="nl-label nl-goldtxt">THE MOVEMENT</span>
            <h2 className="nl-h">DFW is coming together.</h2>
            <div className="nl-two">
              <div className="nl-panel">
                <h3>One movement. Three ways to vote.</h3>
                <div className="nl-ways">
                  <span><i className="lg-gold" />Golden Card votes</span><b><Count n={ways.golden} /></b>
                  <span><i className="lg-black" />Black Card votes</span><b><Count n={ways.black} /></b>
                  <span><i className="lg-vote" />Direct online votes</span><b><Count n={ways.online} /></b>
                  {ways.other > 0 && <><span><i className="lg-plain" />Printed cards, posters &amp; more</span><b><Count n={ways.other} /></b></>}
                  <span className="strong">Total student votes</span><b className="strong"><Count n={ways.total} /></b>
                  <span>Unique student participants</span><b><Count n={ways.people} /></b>
                </div>
              </div>
              <div className="col">
                <div className="nl-panel nl-goldpanel">
                  <div className="nl-row between"><h3>The Golden Collection</h3><span className="nl-pill gold">{goldLeft} remaining</span></div>
                  <p>{data.totals.goldenTotal} one-of-a-kind cards. You never know where gold might turn up.</p>
                  <button type="button" className="nl-goldbtn" onClick={() => go("gold")}>View Golden Card activity</button>
                </div>
                <div className="nl-panel nl-blackpanel">
                  <h3>Black Card Relay</h3>
                  <p>{data.totals.handoffs} confirmed handoff{data.totals.handoffs === 1 ? "" : "s"}. Follow the journey from student to student.</p>
                  <button type="button" className="nl-btn" onClick={() => go("relay")}>Explore the relay</button>
                </div>
              </div>
            </div>
            <div className="nl-panel nl-empanel">
              <span className="nl-label nl-goldtxt">PROFESSIONAL OPPORTUNITIES</span>
              <h3 className="nl-h light">Your next clients are closer.</h3>
              <p>Discover student demand and available professional registration spots in your city.</p>
              <a className="nl-goldbtn" href="/pro/sign-up">Explore professional opportunities</a>
            </div>
            <button type="button" className="nl-btn ghost wide" onClick={() => go("places")}>Explore community locations</button>
          </section>
        )}

        {/* ───────── Golden Cards ───────── */}
        {tab === "gold" && (
          <section className="nl-sec">
            <span className="nl-label nl-goldtxt">THE GOLDEN COLLECTION</span>
            <h2 className="nl-h">{data.totals.goldenTotal} Golden Cards.</h2>
            <p className="nl-sub">You never know where gold might turn up.</p>
            <div className="nl-panel">
              <div className="nl-row between"><span><b className="nl-big"><Count n={data.totals.goldenCollected} /></b> collected</span><span><b className="nl-big">{goldLeft}</b> remaining</span></div>
              <div className="nl-bar gold"><i style={{ width: `${(data.totals.goldenCollected / Math.max(1, data.totals.goldenTotal)) * 100}%` }} /></div>
              <div className="nl-grid25">
                {data.golden.map((g) => (
                  <div key={g.seq} className={`nl-mini${g.collected ? " got" : ""}`} title={g.collected ? `${g.label} — collected` : g.label}>
                    <span>{String(g.seq).padStart(2, "0")}</span>{g.collected && <em aria-label="Collected">✓</em>}
                  </div>
                ))}
              </div>
            </div>
            <div className="nl-panel">
              <h3>Confirmed discoveries</h3>
              {data.golden.filter((g) => g.collected).length === 0 && <p className="nl-note">No Golden Card has been collected yet.</p>}
              {data.golden.filter((g) => g.collected).sort((a, b) => String(b.at).localeCompare(String(a.at))).map((g) => (
                <button key={g.seq} type="button" className="nl-li" onClick={() => { setCity(g.city); fly(g.point, 11); }}>
                  <b>{g.label}</b><span>{g.city ? `${g.city}, TX` : "City not shared"} · {fmt(g.at)}</span>
                </button>
              ))}
              <p className="nl-note">Golden Cards show here once a student adds one to their Nearest account. No clues, no hiding places.</p>
            </div>
          </section>
        )}

        {/* ───────── Black Card Relay ───────── */}
        {tab === "relay" && (
          <section className="nl-sec">
            <span className="nl-label">THE STUDENT RELAY</span>
            <h2 className="nl-h">Follow the Black Cards.</h2>
            <p className="nl-sub">One student to another. One city to the next.</p>
            <div className="nl-two">
              <div className="nl-panel">
                <label className="nl-f">Choose a Black Card
                  <select value={card} onChange={(e) => setCard(e.target.value)}>
                    <option value="">Select a card…</option>
                    {relayCards.map((c) => <option key={c.id} value={c.id}>{c.label} — {c.available ? "available for pickup" : c.state === "active" && c.claimed > 0 ? "circulating" : c.stateLabel.toLowerCase()}</option>)}
                  </select>
                </label>
                {relayCards.length === 0 && <p className="nl-note">No Black Cards are out yet. Check back soon.</p>}
                {!selCard && near && (() => {
                  const pick = relayCards.filter((c) => c.available && c.point).map((c) => ({ c, mi: miles(near.point, c.point!) })).sort((x, y) => x.mi - y.mi).slice(0, 5);
                  return <><h4>Waiting at stores near {near.name}</h4>
                    {pick.length === 0 && <p className="nl-note">No Black Card is waiting at a store near there yet.</p>}
                    {pick.map(({ c, mi }) => <button key={c.id} type="button" className="nl-li" onClick={() => setCard(c.id)}><b>{c.label}</b><span>{c.waitingAt ?? "A store"} · {mi < 0.1 ? "here" : `${mi.toFixed(1)} mi`}</span></button>)}</>;
                })()}
                {selCard && (
                  <div className="nl-detail">
                    <div className="nl-row between"><h3>{selCard.label}</h3><span className={`nl-pill ${selCard.available || selCard.state === "active" ? "ok" : "warn"}`}>{selCard.available ? "Available for pickup" : selCard.state === "active" && selCard.claimed > 0 ? "Circulating" : selCard.stateLabel}</span></div>
                    <div className="nl-kv">
                      <span>Started</span><b>{selCard.launchCity ? `${bare(selCard.launchCity)}, TX` : "—"}</b>
                      <span>Claims</span><b>{selCard.claimed} of {selCard.total} · {selCard.remaining} left</b>
                      {selCard.lastCity ? <><span>Latest confirmed city</span><b>{selCard.lastCity} · {fmt(selCard.lastAt)}</b></> : <><span>Journey</span><b>JOURNEY NOT STARTED</b></>}
                      {selCard.available && selCard.waitingAt && <><span>Waiting at</span><b>{selCard.waitingAt}{selCard.waitingAddress ? <><br /><span className="nl-thin">{selCard.waitingAddress}</span></> : null}</b></>}
                      {selCard.state === "active" && left(selCard.countdown, now) && <><span>Circulation</span><b>{left(selCard.countdown, now)}</b></>}
                    </div>
                    {selCard.state === "inactive" && <p className="nl-warn">This card stopped moving. Nearest will decide where the relay continues.</p>}
                    {selCard.replacedBy && <p className="nl-warn">The relay continues on {selCard.replacedBy}.</p>}
                    {selCard.available && selCard.directions && <a className="nl-btn" href={selCard.directions} target="_blank" rel="noreferrer">Get directions</a>}
                    {selCard.available && <p className="nl-note">At the store, scan the Nearest QR by the counter. The card stays with the employee until it&apos;s released to you.</p>}
                    <ol className="nl-time">
                      {[...selCard.journey].reverse().map((j, i) => <li key={i} className={i === 0 ? "now" : ""}><b>{j.event}</b>{j.city ? ` — ${j.city}` : ""}<span>{j.who ? `${j.who} · ` : ""}{fmt(j.at)}</span></li>)}
                    </ol>
                    <p className="nl-note">The dashed line connects the cities where the card was confirmed, in order — its city-level history, not GPS tracking.</p>
                    <LostReport key={selCard.id} cardId={selCard.id} label={selCard.label} />
                  </div>
                )}
              </div>
              <div className="nl-panel">
                <div className="nl-quad">
                  <div><b><Count n={data.totals.blackActive} /></b><span>Black Cards in circulation</span></div>
                  <div><b><Count n={data.totals.blackRegistered} /></b><span>Black Cards registered</span></div>
                  <div><b><Count n={data.totals.handoffs} /></b><span>Confirmed handoffs</span></div>
                  <div><b><Count n={data.totals.blackVotes} /></b><span>Black Card student votes</span></div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ───────── Student Votes ───────── */}
        {tab === "votes" && (
          <section className="nl-sec">
            <span className="nl-label">YOUR CITY. YOUR VOICE.</span>
            <h2 className="nl-h">What would you like near you?</h2>
            <p className="nl-sub">Tell us which services you want Nearest to bring to your community.</p>
            <div className="nl-panel nl-empanel">
              <h3 className="nl-h light">Cast your student vote</h3>
              <p>Pick your city and every service you want close by — hair, nails, lashes, barbering, brows, makeup and more. It takes about a minute. Then create your free Nearest student account if you&apos;d like.</p>
              <a className="nl-goldbtn" href="/vote">Vote now</a>
            </div>
            <div className="nl-two">
              <div className="nl-panel">
                <h3>How students are voting</h3>
                <div className="nl-ways">
                  <span><i className="lg-gold" />Golden Card votes</span><b>{ways.golden}</b>
                  <span><i className="lg-black" />Black Card votes</span><b>{ways.black}</b>
                  <span><i className="lg-vote" />Direct online votes</span><b>{ways.online}</b>
                  {ways.other > 0 && <><span><i className="lg-plain" />Printed cards, posters &amp; more</span><b>{ways.other}</b></>}
                  <span className="strong">Total</span><b className="strong">{ways.total}</b>
                </div>
              </div>
              <div className="nl-panel">
                <h3>Trending cities</h3>
                {topCities.length === 0 && <p className="nl-note">Cities show here once they have at least 3 votes.</p>}
                {topCities.map((v) => (
                  <button key={v.city} type="button" className="nl-trend" onClick={() => { setCity(v.city); fly(v.point, 11); }}>
                    <span className="nl-row between"><b>{v.city}</b><span>{v.votes}</span></span>
                    <span className="nl-bar"><i style={{ width: `${(v.votes / maxCity) * 100}%` }} /></span>
                    {v.top.length > 0 && <span className="nl-thin">{v.top.join(" · ")}</span>}
                  </button>
                ))}
              </div>
            </div>
            <p className="nl-note">Students vote for the services they want available — not the prices.</p>
          </section>
        )}

        {/* ───────── Community Locations ───────── */}
        {tab === "places" && (
          <section className="nl-sec">
            <span className="nl-label">OUR COMMUNITY</span>
            <h2 className="nl-h">Community locations</h2>
            <p className="nl-sub">Local businesses, churches, youth programs and organizations supporting students.</p>
            {data.places.length === 0 && <p className="nl-note">Participating locations show here once they agree to be listed.</p>}
            <div className="nl-cardsgrid">
              {data.places.map((p) => (
                <div key={p.id} className={`nl-panel${place === p.id ? " on" : ""}`}>
                  <span className="nl-label">{p.kind ?? "Community business"}</span>
                  <h3>{p.name}</h3>
                  {p.address && <p className="nl-thin">{p.address}{p.city && !p.address.includes(p.city) ? `, ${p.city}` : ""}</p>}
                  <p className="nl-thin">Nearest resources: {p.pickup ? "Black Card pickup, Nearest information" : "Nearest information and posters"}</p>
                  {p.comment && <blockquote>&ldquo;{p.comment}&rdquo;</blockquote>}
                  <button type="button" className="nl-btn ghost" onClick={() => { setPlace(p.id); setCity(p.city); fly(p.point, 14); mapTop.current?.scrollIntoView({ behavior: "smooth" }); }}>View on map</button>
                </div>
              ))}
            </div>
            <p className="nl-note">Want your business, church or program listed? Email support@usenearest.com.</p>
          </section>
        )}

        {/* ───────── Open Spots for Pros ───────── */}
        {tab === "pros" && (
          <section className="nl-sec">
            <span className="nl-label">NEAREST FOR PROFESSIONALS</span>
            <h2 className="nl-h">Students are looking for you.</h2>
            <p className="nl-sub">Nearest connects students looking for affordable beauty and self-care services with professionals looking to grow their clientele.</p>
            <div className="nl-benefits">
              <div><b>Grow your clientele</b><span>Connect with students in your city.</span></div>
              <div><b>Local visibility</b><span>Be discovered by service and location.</span></div>
              <div><b>Build your business</b><span>Fill available appointment times.</span></div>
              <div><b>Give back</b><span>One complimentary service, one time.</span></div>
            </div>
            <div className="nl-panel">
              <div className="nl-row between"><h3>Nearest is growing</h3><span className="nl-pill ok">Live</span></div>
              <div className="nl-quad three">
                <div><b><Count n={data.people.students} /></b><span>Students enrolled</span></div>
                <div><b><Count n={data.people.pros} /></b><span>Professionals enrolled</span></div>
                <div><b><Count n={data.totals.openSpots} /></b><span>Spots still open in DFW</span></div>
              </div>
            </div>
            <div className="nl-panel">
              <h3>Find your opportunity</h3>
              <div className="nl-row">
                <label className="nl-f grow">City<select value={proCity} onChange={(e) => { setProCity(e.target.value); const s = data.spots.find((x) => x.city === e.target.value); if (s) { setCity(s.city); fly(s.point, 11); } }}><option value="">Choose your city…</option>{proCities.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                <label className="nl-f grow">Service<select value={proCat} onChange={(e) => setProCat(e.target.value)}><option value="">All services</option>{data.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              </div>
              {(() => {
                const cats = selSpot ? selSpot.cats.filter((k) => !proCat || k.name === proCat) : [];
                const interested = selSpot ? cats.reduce((n, k) => n + k.interested, 0) : 0;
                const taken = cats.reduce((n, k) => n + k.taken, 0);
                const open = cats.reduce((n, k) => n + k.open, 0);
                return selSpot ? (
                  <div className="nl-quad three">
                    <div><b>{interested}</b><span>Interested students</span></div>
                    <div><b>{taken}</b><span>Registered professionals</span></div>
                    <div><b className={open ? "ok" : "bad"}>{open}</b><span>Open spots</span></div>
                  </div>
                ) : <p className="nl-note">Pick your city to see student demand and open spots.</p>;
              })()}
              <a className="nl-btn" href="/pro/sign-up">Register as a professional</a>
            </div>
            {selSpot && (
              <div className="nl-panel">
                <h3>Available spots in {selSpot.city}</h3>
                <p className="nl-note">Every city and service opens with a small number of spots. When they fill, that service closes (waitlist).</p>
                <div className="nl-catlist">
                  {selSpot.cats.filter((k) => !proCat || k.name === proCat).map((k) => (
                    <div key={k.name} className="nl-cat">
                      <div className="nl-row between"><b>{k.name}</b>{k.open > 0 ? <a className="nl-join" href="/pro/sign-up">Join</a> : <button type="button" className="nl-join full" disabled>Full</button>}</div>
                      <span className="nl-thin">{k.interested} interested student{k.interested === 1 ? "" : "s"} · <span className="ok">{k.open} open</span> · <span className="bad">{k.taken} filled</span> of {k.cap}</span>
                      <span className="nl-cap" aria-hidden="true">{Array.from({ length: k.cap }, (_, i) => <i key={i} className={i < k.taken ? "f" : "o"} />)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="nl-panel">
              <h3>Who can join?</h3>
              <ul className="nl-ul">
                <li>Licensed professionals</li>
                <li>Recent graduates and professionals whose license is pending</li>
                <li>Professionals currently enrolled in a beauty, barber or trade program</li>
                <li>Self-taught professionals</li>
                <li>Home-based businesses and professionals who travel to clients</li>
              </ul>
              <p className="nl-note">You follow your state&apos;s licensing rules for the services you offer. Students always see the price you set — every service stays student-priced (no service over $150).</p>
            </div>
            <div className="nl-panel nl-empanel">
              <span className="nl-label nl-goldtxt">COMMUNITY CONTRIBUTOR</span>
              <h3 className="nl-h light">Give back once.</h3>
              <p>Every professional on Nearest gives one complimentary service to an eligible student — you choose which service. It&apos;s a one-time contribution, not an ongoing free-service obligation.</p>
            </div>
            <a className="nl-goldbtn wide" href="/pro/sign-up">Join Nearest as a professional</a>
          </section>
        )}

        <section className="nl-feats" aria-label="Explore">
          <div className="nl-feat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/live/student-1.webp" alt="" loading="lazy" />
            <div><h3>The Golden Collection</h3><span className="nl-chip gold">{goldLeft} Remaining</span><button type="button" className="nl-goldbtn sm" onClick={() => go("gold")}>View Activity <span aria-hidden="true">→</span></button></div>
          </div>
          <div className="nl-feat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/live/student-3.webp" alt="" loading="lazy" />
            <div><h3>The Black Card Relay</h3><span className="nl-chip">{data.totals.handoffs} Confirmed Handoff{data.totals.handoffs === 1 ? "" : "s"}</span><button type="button" className="nl-goldbtn sm" onClick={() => go("relay")}>Explore Relay <span aria-hidden="true">→</span></button></div>
          </div>
          <div className="nl-feat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/live/pro-portrait.webp" alt="" loading="lazy" />
            <div><h3>For Beauty &amp; Wellness Pros</h3><p>View demand and open registration spots in your city.</p><a className="nl-goldbtn sm" href="/pro/sign-up">Explore Opportunities <span aria-hidden="true">→</span></a></div>
          </div>
        </section>
      </main>

      <section className="nl-foot">
        <div className="nl-foot-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="nl-foot-photo"><img src="/live/prom-couple.webp" alt="A couple dressed up for prom" loading="lazy" /></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="nl-foot-sig" src="/live/look-good.png" alt="Look Good. Feel Good. Do You." loading="lazy" />
          <div className="nl-foot-cta">
            <h2>Get Started Today</h2>
            <p><span>✓ Vote</span><span>✓ Book</span><span>✓ Save</span></p>
            <a className="nl-goldbtn" href="/sign-up">Create Student Account <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </section>

      {how && (
        <div className="nl-how-back" onClick={(e) => { if (e.target === e.currentTarget) setHow(false); }}>
          <div className="nl-how" role="dialog" aria-modal="true" aria-labelledby="nl-how-title">
            <div className="nl-how-top">
              <span className="nl-eyebrow">NEAREST GRANTED</span>
              <button type="button" className="nl-how-x" aria-label="Close" onClick={() => setHow(false)}>{ICON('<path d="M6 6l12 12M18 6L6 18"/>', 22)}</button>
            </div>
            <h2 id="nl-how-title">How the GRANTED Experience works</h2>
            <p className="nl-how-lead">Find the Gold. Follow the Black. Make your vote count.</p>
            <ol className="nl-how-steps">
              <li><b>Cast your student vote</b><span>Pick your city and every service you want close by — hair, nails, lashes, barbering, brows, makeup and more. It takes about a minute.</span></li>
              <li><b>Find the Gold</b><span>{data.totals.goldenTotal} one-of-a-kind GRANTED Golden Cards wait at participating stores. You never know where gold might turn up.</span></li>
              <li><b>Follow the Black</b><span>GRANTED Black Cards travel from student to student. Search your city or ZIP on the map to see stores where a Black Card is waiting for pickup.</span></li>
              <li><b>Tap the card with your phone</b><span>Vote, then create your free Nearest account and verify you&apos;re a student — with a code sent to your school email, or your school ID and a live selfie.</span></li>
              <li><b>Claim it at the store</b><span>Your phone shows &ldquo;Ready for Card.&rdquo; The store employee enters the store&apos;s secret number on your phone and hands you the card. Its reward goes straight onto your Nearest account.</span></li>
              <li><b>Pass the Black Card on</b><span>Tap Pass the card in your account. The next student taps their phone to the card and you approve it. Your reward is confirmed once they finish. A Golden Card is yours to keep — it&apos;s never passed.</span></li>
              <li><b>Use your reward when you book</b><span>Choose it at checkout on a participating professional&apos;s service. The Deposit/Booking Fee is always paid.</span></li>
            </ol>
            <p className="nl-note">One Golden Card and one Black Card reward per student. The map only shows cities — never a name, school or where a person is.</p>
            <div className="nl-how-btns">
              <a className="nl-goldbtn" href="/vote">Cast Your Student Vote <span aria-hidden="true">→</span></a>
              <button type="button" className="nl-btn ghost" onClick={() => { setHow(false); go("all"); }}>See the live map</button>
            </div>
          </div>
        </div>
      )}

      <nav className="nl-bottom" aria-label="Nearest LIVE">
        {BOTTOM.map(([k, l, d]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => go(k)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
            <span>{l}</span>
          </button>
        ))}
      </nav>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.nl{--em:#10271D;--em2:#1C412E;--deep:#0A1C14;--pearl:#F5F3ED;--cream:#F7F2E8;--white:#FFFDF8;--gold:#D9BD79;--goldd:#9C7A2E;--black:#090C0A;--sage:#E3EDE0;--line:#E6DECD;--muted:#5F6B63;
  --g:linear-gradient(180deg,#F6E3AE 0%,#DDBB6C 52%,#C29A48 100%);--display:var(--font-display,'Bodoni Moda',serif);
  background:var(--cream);color:var(--em);min-height:100vh;font-family:var(--font-body,Manrope,system-ui);padding-bottom:84px}
.nl *{box-sizing:border-box}
.nl-head{position:sticky;top:0;z-index:40;display:flex;justify-content:space-between;align-items:center;padding:12px 18px;background:rgba(10,28,20,.96);backdrop-filter:blur(10px);border-bottom:1px solid rgba(217,189,121,.22)}
.nl-brand{display:flex;flex-direction:column;align-items:center;gap:0;text-decoration:none}
.nl-logo{height:40px;width:auto;display:block}
.nl-live{display:inline-flex;align-items:center;gap:6px;font-size:10px;font-weight:800;letter-spacing:.42em;color:var(--pearl);margin-top:-2px;padding-left:.42em}
.nl-live i{width:6px;height:6px;border-radius:50%;background:#2E9E62;animation:nlpulse 2s infinite}
@keyframes nlpulse{0%{box-shadow:0 0 0 0 rgba(46,158,98,.55)}70%{box-shadow:0 0 0 8px rgba(46,158,98,0)}100%{box-shadow:0 0 0 0 rgba(46,158,98,0)}}
.nl-headbtns{display:flex;gap:4px;align-items:center}
.nl-headbtns button,.nl-headbtns a{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border:0;background:none;color:var(--pearl);cursor:pointer;border-radius:12px}
.nl-headbtns button:hover,.nl-headbtns a:hover{background:rgba(245,243,237,.08)}
.nl-menu{position:absolute;right:12px;top:calc(100% + 6px);width:min(300px,calc(100vw - 24px));background:var(--deep);border:1px solid rgba(217,189,121,.3);border-radius:18px;padding:8px;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.4);animation:nlin .2s ease}
.nl-menu a,.nl-menu button{display:block;text-align:left;padding:14px 14px;border:0;background:none;color:var(--pearl);font:600 15px var(--font-body,Manrope,system-ui);text-decoration:none;border-radius:12px;cursor:pointer}
.nl-menu a:hover,.nl-menu button:hover{background:rgba(217,189,121,.12);color:#F6E3AE}
.nl-hero{position:relative;overflow:hidden;background:var(--deep);color:var(--white)}
.nl-hero-img{position:relative;display:block;width:100%;aspect-ratio:1672/941;height:auto;object-fit:cover;object-position:center 20%}
.nl-hero-shade{position:absolute;left:0;right:0;top:0;aspect-ratio:1672/941;background:linear-gradient(180deg,rgba(10,28,20,0) 55%,rgba(10,28,20,.9) 92%,var(--deep) 100%);pointer-events:none}
.nl-hero-in{position:relative;z-index:1;width:100%;max-width:1240px;margin:-34px auto 0;padding:0 20px 38px;display:flex;flex-direction:column;gap:16px}
.nl-eyebrow{font-size:12px;font-weight:700;letter-spacing:.2em;color:var(--pearl)}
.nl-eyebrow i{font-style:normal;color:var(--gold);margin:0 8px}
.nl-hero h1{font-family:var(--display);font-weight:600;font-size:clamp(38px,10.5vw,76px);line-height:1.04;margin:0;color:var(--white);letter-spacing:-.01em;max-width:620px}
.nl-hero h1 em{display:block;font-weight:500;font-style:italic;color:#F3DFA6}
.nl-hero p{margin:0;font-size:17px;line-height:1.6;color:#E2DED3;max-width:430px}
.nl-hero .nl-goldbtn{align-self:stretch;margin-top:8px}
@media(min-width:900px){.nl-hero{min-height:680px;display:flex;align-items:center}.nl-hero-img{position:absolute;inset:0;height:100%;aspect-ratio:auto;object-position:center 12%}.nl-hero-shade{inset:0;aspect-ratio:auto;background:linear-gradient(90deg,rgba(10,28,20,.96) 0%,rgba(10,28,20,.82) 34%,rgba(10,28,20,.15) 62%,rgba(10,28,20,0) 100%)}.nl-hero-in{margin:0 auto;padding:90px 40px}.nl-hero .nl-goldbtn{align-self:flex-start}}
.nl-goldbtn{align-self:flex-start;margin-top:8px}
@media(min-width:900px){.nl-hero{min-height:680px;align-items:center}.nl-hero-img{object-position:center 12%}.nl-hero-shade{background:linear-gradient(90deg,rgba(10,28,20,.96) 0%,rgba(10,28,20,.82) 34%,rgba(10,28,20,.15) 62%,rgba(10,28,20,0) 100%)}.nl-hero-in{padding:90px 40px}}
.nl-goldbtn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:54px;background:var(--g);color:#1E1606;border:0;border-radius:999px;padding:0 30px;font-weight:800;font-size:16px;text-decoration:none;cursor:pointer;box-shadow:0 1px 0 rgba(255,255,255,.6) inset,0 10px 24px rgba(156,122,46,.28);transition:transform .15s,box-shadow .15s}
.nl-goldbtn:hover{transform:translateY(-1px);box-shadow:0 1px 0 rgba(255,255,255,.6) inset,0 14px 30px rgba(156,122,46,.38)}
.nl-goldbtn.sm{min-height:46px;padding:10px 18px;font-size:14px;line-height:1.25;text-align:center;max-width:100%}
.nl-goldbtn.wide,.nl-btn.wide{width:100%;margin-top:6px}
.nl-catsec{background:var(--deep);padding:6px 0 26px}
.nl-cats{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 20px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch;max-width:1240px;margin:0 auto}
.nl-cats::-webkit-scrollbar{display:none}
.nl-cat-tile{position:relative;flex:0 0 132px;aspect-ratio:4/5;margin:0;border-radius:16px;overflow:hidden;scroll-snap-align:start;border:1.5px solid rgba(217,189,121,.75);box-shadow:0 10px 24px rgba(0,0,0,.35)}
.nl-cat-tile img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s ease}
.nl-cat-tile:hover img{transform:scale(1.05)}
.nl-cat-tile figcaption{position:absolute;inset:auto 0 0 0;padding:28px 8px 12px;text-align:center;font-weight:800;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#fff;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.72))}
@media(min-width:900px){.nl-cats{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));overflow:visible;padding:4px 40px 6px}.nl-cat-tile{flex:none}}
.nl-perks{background:var(--em);color:var(--pearl);border-top:1px solid rgba(217,189,121,.18)}
.nl-perks-in{max-width:1240px;margin:0 auto;padding:34px 22px 38px;display:flex;flex-direction:column;align-items:center;gap:30px}
.nl-perks ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 18px;width:100%}
.nl-perks li{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;font-size:12.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;line-height:1.45}
.nl-perks li:last-child{grid-column:1/-1}
.nl-perk-ic{color:var(--gold)}
.nl-sig{width:min(300px,80%);height:auto}
@media(min-width:900px){.nl-perks-in{flex-direction:row;padding:30px 40px;gap:20px}.nl-perks ul{grid-template-columns:repeat(5,minmax(0,1fr));gap:0;flex:1}.nl-perks li{padding:0 14px;border-right:1px solid rgba(217,189,121,.3)}.nl-perks li:last-child{grid-column:auto}.nl-sig{width:250px;flex:0 0 auto;margin-left:14px}}
.nl-granted{background:linear-gradient(180deg,#F3EAD6,#FBF7EE);border-bottom:1px solid var(--line)}
.nl-granted-in{max-width:1240px;margin:0 auto;display:flex;flex-direction:column}
.nl-granted-img{width:100%;height:auto;display:block}
.nl-granted-copy{padding:26px 22px 34px;display:flex;flex-direction:column;gap:12px}
.nl-granted h2{font-family:var(--display);font-weight:600;font-size:clamp(30px,7.4vw,46px);line-height:1.06;margin:0;color:var(--em)}
.nl-granted h2 span{letter-spacing:.04em}
.nl-granted p{margin:0;font-size:17px;line-height:1.55;color:#2E3B33}
.nl-granted .nl-goldbtn{align-self:flex-start;margin-top:6px}
@media(min-width:900px){.nl-granted-in{flex-direction:row;align-items:center}.nl-granted-img{width:56%}.nl-granted-copy{padding:40px 44px}}
.nl-wrap{max-width:1240px;margin:0 auto;padding:30px 16px 40px;display:flex;flex-direction:column;gap:16px}
@media(min-width:900px){.nl-wrap{padding:48px 40px 56px;gap:22px}}
.nl-anchor{scroll-margin-top:76px}
.nl-mapcard{background:#0B1F16;border-radius:24px;overflow:hidden;box-shadow:0 24px 50px rgba(10,28,20,.28);border:1px solid rgba(217,189,121,.25)}
.nl-map{position:relative;height:clamp(460px,72vh,640px);background:#0B1F16}
@media(min-width:900px){.nl-map{height:760px}}
.nl-mapcard.full{position:fixed;inset:0;z-index:1000;border-radius:0;border:0;display:flex;flex-direction:column}
.nl-mapcard.full .nl-map{flex:1;height:auto}
.nl-region{position:absolute;top:14px;left:14px;z-index:2;background:rgba(10,28,20,.82);color:#F3DFA6;border:1px solid rgba(217,189,121,.6);font-size:12px;letter-spacing:.16em;font-weight:800;padding:9px 14px;border-radius:999px;pointer-events:none}
.nl-ctrl{position:absolute;top:14px;right:14px;z-index:2;display:flex;flex-direction:column;gap:8px}
.nl-ctrl button{width:44px;height:44px;border-radius:12px;border:0;background:var(--white);color:var(--em);font-size:22px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.35)}
.nl-ctrl button:first-child{background:var(--g);color:#1E1606}
.nl-fulltabs{position:absolute;left:12px;right:70px;bottom:14px;z-index:2;display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}
.nl-fulltabs::-webkit-scrollbar{display:none}
.nl-fulltabs button{flex:0 0 auto;min-height:42px;border:1px solid rgba(217,189,121,.5);background:rgba(10,28,20,.85);color:var(--pearl);border-radius:999px;padding:0 16px;font:700 13.5px var(--font-body,Manrope,system-ui);cursor:pointer}
.nl-fulltabs button[aria-pressed=true]{background:var(--g);color:#1E1606;border-color:transparent}
.nl-fail{position:absolute;inset:auto 12px 12px 12px;z-index:3;background:var(--white);border-radius:12px;padding:10px 12px;font-size:13px}
.nl-mk{border:0;background:none;padding:0;cursor:pointer;transition:transform .2s}
.nl-mk:hover{transform:scale(1.08)}
.nl-mk-gold,.nl-mk-black,.nl-mk-blue,.nl-mk-plus,.nl-mk-vote{display:flex;align-items:center;justify-content:center;border-radius:50%;box-shadow:0 0 0 5px rgba(217,189,121,.10),0 4px 12px rgba(0,0,0,.5)}
.nl-mk-gold{width:36px;height:36px;background:linear-gradient(135deg,#B8923F,#F0DB9C 50%,#C9A24E);border:2px solid #FFF6DC}
.nl-mk-black{width:34px;height:34px;background:#090C0A;border:2px solid #E9E6DF;border-radius:9px}
.nl-mk-blue{width:32px;height:32px;background:#3E73A8;border:2px solid #F5F3ED}
.nl-mk-plus{width:30px;height:30px;background:#F5F3ED;color:#10271D;font:800 17px/1 Manrope,system-ui;border:1.5px solid #D9BD79}
.nl-mk-vote{background:#2E8A57;color:#fff;font:800 12px Manrope,system-ui;border:2px solid #CFE8D7}
.nl-legend{display:flex;gap:10px 22px;flex-wrap:wrap;justify-content:center;font-size:13px;color:#E8E3D6;align-items:center;padding:14px 18px;background:#0A1C14;border-top:1px solid rgba(217,189,121,.2)}
.nl-legend span,.nl-ways span{display:inline-flex;align-items:center;gap:8px}
.nl i[class^=lg-]{display:inline-block;width:13px;height:13px;border-radius:50%;flex:0 0 auto}
.nl .lg-gold{background:linear-gradient(135deg,#B8923F,#F0DB9C,#C9A24E)}.nl .lg-black{background:#090C0A;border:1.5px solid #E9E6DF;border-radius:3px!important}.nl .lg-vote{background:#2E8A57}.nl .lg-blue{background:#3E73A8}.nl .lg-plus{background:#F5F3ED;border:1.5px solid #D9BD79}.nl .lg-plain{background:#C9C4B8}
.nl-note{font-size:12.5px;color:var(--muted);margin:0}
.nl-note.center{text-align:center}
.nl-box{background:var(--white);border:1px solid var(--line);border-radius:22px;padding:22px 20px;display:flex;flex-direction:column;gap:16px;box-shadow:0 8px 24px rgba(60,48,20,.06);scroll-margin-top:80px}
@media(min-width:900px){.nl-box{padding:28px 32px}}
.nl-boxh{font-family:var(--display);font-weight:600;font-size:28px;margin:0;color:var(--em);padding-bottom:12px;border-bottom:1px solid var(--line)}
.nl-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0}
.nl-stats div{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:16px 8px}
.nl-stats div:nth-child(odd){border-right:1px solid var(--line)}
.nl-stats div:nth-child(-n+2){border-bottom:1px solid var(--line)}
.nl-stats b{font-family:var(--display);font-weight:600;font-size:clamp(32px,8vw,48px);line-height:1;color:var(--em)}
.nl-stats span{font-size:13px;color:#3F4A43;line-height:1.35}
@media(min-width:900px){.nl-stats{grid-template-columns:repeat(4,minmax(0,1fr))}.nl-stats div{border-bottom:0!important;border-right:1px solid var(--line)}.nl-stats div:last-child{border-right:0}}
.nl-findrow{display:flex}
.nl-f select,.nl-f input,.nl-f textarea{border:1px solid var(--line);background:#fff;color:var(--em);border-radius:999px;padding:0 18px;min-height:50px;font:15px var(--font-body,Manrope,system-ui)}
.nl-f textarea{border-radius:14px;padding:12px 14px}
.nl-search{flex:1;min-width:0;display:flex;align-items:center;gap:8px;border:1px solid var(--line);background:#fff;border-radius:999px;padding:4px 4px 4px 16px;color:var(--muted)}
.nl-search input{flex:1;min-width:0;border:0;outline:none;background:none;font-size:16px;color:var(--em);min-height:44px}
.nl-search button{background:var(--em2);color:var(--white);border:0;border-radius:999px;padding:0 20px;min-height:44px;font-weight:800;font-size:14px;cursor:pointer}
.nl-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;background:var(--em2);color:var(--white);border:0;border-radius:999px;padding:0 22px;font-weight:800;font-size:14.5px;cursor:pointer;text-decoration:none;text-align:center;transition:background .15s}
.nl-btn:hover{background:var(--em)}
.nl-btn.ghost{background:transparent;color:var(--em2);border:1.5px solid var(--em2)}
.nl-tabs{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;padding:2px 0;-webkit-overflow-scrolling:touch}
.nl-tabs::-webkit-scrollbar{display:none}
.nl-tabs button{flex:0 0 auto;min-height:46px;border:1px solid var(--line);background:#F4EEE2;color:var(--em);border-radius:999px;padding:0 20px;font-weight:700;font-size:14.5px;cursor:pointer;transition:background .2s,color .2s}
.nl-tabs button[aria-pressed=true]{background:var(--g);color:#1E1606;border-color:transparent;box-shadow:0 6px 16px rgba(156,122,46,.25)}
.nl-city{background:var(--white);border:1px solid var(--line);border-radius:22px;padding:20px;display:flex;flex-direction:column;gap:14px;animation:nlin .25s ease;box-shadow:0 8px 24px rgba(60,48,20,.06)}
@keyframes nlin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.nl-city-top{display:flex;justify-content:space-between;align-items:center}
.nl-city h3{font-family:var(--display);font-weight:600;font-size:30px;margin:0}
.nl-x{border:0;background:none;font-size:28px;color:var(--muted);cursor:pointer;line-height:1;width:44px;height:44px}
.nl-city-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}
@media(min-width:720px){.nl-city-grid{grid-template-columns:repeat(5,1fr)}}
.nl-city-grid div,.nl-quad div{display:flex;flex-direction:column;gap:3px}
.nl-city-grid b,.nl-quad b{font-family:var(--display);font-weight:600;font-size:30px;line-height:1.05}
.nl-city-grid span,.nl-quad span{font-size:13px;color:var(--muted)}
.nl-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.nl-row.between{justify-content:space-between}
.nl-sec{display:flex;flex-direction:column;gap:14px;margin-top:10px;animation:nlin .3s ease}
.nl-label{font-size:12px;letter-spacing:.24em;font-weight:800;color:var(--goldd);text-transform:uppercase}
.nl-goldtxt{color:var(--goldd)}
.nl-h{font-family:var(--display);font-weight:600;font-size:clamp(32px,7vw,48px);line-height:1.06;margin:0;color:var(--em)}
.nl-h.light{color:var(--white)}
.nl-sub{margin:0 0 4px;color:#3F4A43;font-size:16px;line-height:1.6}
.nl-two{display:grid;gap:14px}
@media(min-width:900px){.nl-two{grid-template-columns:1fr 1fr;align-items:start}}
.nl .col{display:flex;flex-direction:column;gap:14px}
.nl-panel{background:var(--white);border:1px solid var(--line);border-radius:22px;padding:22px;display:flex;flex-direction:column;gap:12px;box-shadow:0 8px 24px rgba(60,48,20,.05)}
.nl-panel.on{border-color:var(--gold);box-shadow:0 0 0 2px rgba(217,189,121,.4)}
.nl-panel h3{margin:0;font-family:var(--display);font-weight:600;font-size:24px;color:var(--em)}
.nl-panel h4{margin:6px 0 0;font-size:14px}
.nl-panel p{margin:0;color:#3F4A43;font-size:15px;line-height:1.55}
.nl-goldpanel{background:linear-gradient(180deg,#FFFDF8,#F8EFD9);border-color:#E7D5A6}
.nl-blackpanel{background:#0E0F0E;border-color:#0E0F0E;color:var(--pearl)}
.nl-blackpanel h3{color:var(--pearl)}.nl-blackpanel p{color:#C9C5BB}
.nl-blackpanel .nl-btn{background:var(--pearl);color:#0E0F0E}
.nl-empanel{background:var(--em);border-color:var(--em);color:var(--white)}
.nl-empanel p{color:#D8E2DA}.nl-empanel h3{color:var(--white)}
.nl-empanel .nl-label,.nl-empanel .nl-goldtxt{color:var(--gold)}
.nl-ways{display:grid;grid-template-columns:1fr auto;gap:0}
.nl-ways span,.nl-ways b{padding:12px 0;border-bottom:1px solid #EFE8DA;font-size:15px}
.nl-ways b{text-align:right;font-weight:800}
.nl-ways .strong{font-weight:800;border-bottom:0}
.nl-pill,.nl-chip{display:inline-flex;align-items:center;font-size:13px;font-weight:700;border-radius:999px;padding:6px 14px;background:#ECE7DC;color:var(--em2)}
.nl-pill.gold,.nl-chip.gold{background:var(--g);color:#1E1606}.nl-pill.warn{background:#FFF1D2;color:#7A5B00}.nl-pill.ok{background:var(--sage);color:var(--em2)}
.nl-big{font-family:var(--display);font-weight:600;font-size:32px}
.nl-bar{display:block;height:6px;border-radius:99px;background:#ECE6D8;overflow:hidden}
.nl-bar i{display:block;height:100%;background:linear-gradient(90deg,#1C412E,#2E8A57);border-radius:99px;transition:width .8s ease}
.nl-bar.gold i{background:linear-gradient(90deg,#B8923F,#F0DB9C,#C9A24E)}
.nl-grid25{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:6px}
.nl-mini{position:relative;aspect-ratio:1.586;border-radius:8px;background:#F4EEE2;border:1px dashed #D9C892;display:flex;align-items:center;justify-content:center;font:700 11px Manrope,system-ui;color:#A8935A}
.nl-mini.got{background:linear-gradient(125deg,#9C7A2E,#E9D08C 30%,#C9A24E 55%,#F6E6B4 72%,#B48A36);border:1px solid #B8923F;color:#2A2210;box-shadow:0 4px 10px rgba(156,122,46,.35)}
.nl-mini em{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:var(--em2);color:#fff;font:800 11px/18px Manrope,system-ui;text-align:center;font-style:normal}
.nl-li{display:flex;flex-direction:column;gap:2px;text-align:left;border:1px solid #EFE8DA;background:#FBF8F1;border-radius:14px;padding:12px 14px;cursor:pointer;color:var(--em);min-height:44px}
.nl-li span{font-size:12.5px;color:var(--muted)}
.nl-f{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:700;color:var(--em)}
.nl-f.grow{flex:1 1 180px}
.nl-detail{display:flex;flex-direction:column;gap:10px;border-top:1px solid #EFE8DA;padding-top:12px}
.nl-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:14px}.nl-kv span{color:var(--muted)}
.nl-thin{font-weight:400;font-size:13px;color:var(--muted)}
.nl-time{list-style:none;margin:4px 0 0;padding:0 0 0 18px;border-left:1.5px solid #D9CFB6;display:flex;flex-direction:column;gap:12px}
.nl-time li{position:relative;font-size:14px}
.nl-time li::before{content:"";position:absolute;left:-24.5px;top:4px;width:10px;height:10px;border-radius:50%;background:#fff;border:2px solid var(--em2)}
.nl-time li.now::before{background:var(--gold);border-color:var(--goldd)}
.nl-time span{display:block;font-size:12px;color:var(--muted)}
.nl-quad{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
.nl-quad.three{grid-template-columns:repeat(3,1fr)}
.nl .ok{color:#2E7D4F}.nl .bad{color:#B3261E}
.nl-trend{display:flex;flex-direction:column;gap:6px;border:0;background:none;padding:10px 0;border-bottom:1px solid #EFE8DA;text-align:left;cursor:pointer;color:var(--em);font-size:15px}
.nl-cardsgrid{display:grid;gap:14px}
@media(min-width:720px){.nl-cardsgrid{grid-template-columns:1fr 1fr}}
.nl blockquote{font-family:var(--display);font-style:italic;margin:0;color:#3F4A43}
.nl-benefits{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
@media(min-width:900px){.nl-benefits{grid-template-columns:repeat(4,1fr)}}
.nl-benefits div{background:#F4EEE2;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:4px}
.nl-benefits b{font-size:15px;color:var(--em)}.nl-benefits span{font-size:13px;color:#3F4A43}
.nl-catlist{display:flex;flex-direction:column}
.nl-cat{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-bottom:1px solid #EFE8DA}
.nl-cap{display:flex;gap:3px}
.nl-cap i{flex:1;height:6px;border-radius:3px}
.nl-cap i.f{background:#B3261E}.nl-cap i.o{background:#2E7D4F}
.nl-join{background:var(--em2);color:#fff;border:0;border-radius:999px;padding:9px 18px;font-weight:800;font-size:13px;text-decoration:none;cursor:pointer}
.nl-join.full{background:#EFEDE7;color:#9A958A;cursor:not-allowed}
.nl-ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:15px}
.nl-lost{border:1px solid #B3261E;color:#B3261E;background:transparent;border-radius:999px;min-height:46px;padding:0 16px;font-weight:800;cursor:pointer}
.nl-lostbox{display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:16px;padding:14px}
.nl-ok{background:#E3F2E8;color:#1F6B3E;border-radius:12px;padding:10px;font-size:13px;margin:0}
.nl-warn{background:#FFF4D6;border-radius:10px;padding:8px 10px;font-size:13px;margin:0}
.nl-feats{display:grid;gap:16px;margin-top:14px}
.nl-feat{display:grid;grid-template-columns:40% minmax(0,1fr);background:var(--white);border:1px solid var(--line);border-radius:22px;overflow:hidden;box-shadow:0 10px 28px rgba(60,48,20,.08);min-height:240px}
.nl-feat img{width:100%;height:100%;object-fit:cover;object-position:center 20%;display:block}
.nl-feat>div{min-width:0;padding:20px 16px;display:flex;flex-direction:column;gap:12px;align-items:flex-start;justify-content:center}
.nl-feat h3{font-family:var(--display);font-weight:600;font-size:clamp(22px,6vw,28px);line-height:1.08;margin:0;color:var(--em);overflow-wrap:break-word}
.nl-feat p{margin:0;font-size:14.5px;line-height:1.5;color:#3F4A43}
@media(min-width:1000px){.nl-feats{grid-template-columns:repeat(3,minmax(0,1fr))}.nl-feat{grid-template-columns:1fr;grid-template-rows:260px auto}.nl-feat>div{padding:22px 24px 26px;justify-content:flex-start}}
.nl-foot{background:var(--deep);color:var(--pearl);overflow:hidden}
.nl-foot-in{max-width:1240px;margin:0 auto;display:grid;grid-template-columns:42% minmax(0,1fr);align-items:center}
.nl-foot-photo{align-self:stretch;background:#F9F1E6;display:flex;align-items:flex-end;justify-content:center}
.nl-foot-photo img{width:100%;height:auto;display:block}
.nl-foot-sig{width:88%;margin:0 auto}
.nl-foot-cta{grid-column:1/-1;padding:28px 20px 44px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;border-top:1px solid rgba(217,189,121,.25)}
.nl-foot-cta h2{font-family:var(--display);font-weight:600;font-size:34px;margin:0;color:var(--white)}
.nl-foot-cta p{margin:0;display:flex;flex-wrap:wrap;justify-content:center;gap:10px 22px;font-size:16px;font-weight:700;color:#E8E3D6}
@media(min-width:900px){.nl-foot-in{grid-template-columns:320px minmax(0,1fr) minmax(0,1fr)}.nl-foot-photo img{width:100%;height:500px;object-fit:cover;object-position:center 8%}.nl-foot-sig{width:min(300px,80%)}.nl-foot-cta{grid-column:auto;border-top:0;border-left:1px solid rgba(217,189,121,.3);padding:40px}}
.nl-foot-cta .nl-goldbtn{align-self:center;margin:0 auto}
.nl-how-back{position:fixed;inset:0;z-index:1100;background:rgba(6,16,11,.72);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center;animation:nlin .2s ease}
.nl-how{width:100%;max-width:640px;max-height:92vh;overflow-y:auto;background:var(--cream);color:var(--em);border-radius:24px 24px 0 0;padding:22px 22px calc(26px + env(safe-area-inset-bottom));box-shadow:0 -10px 40px rgba(0,0,0,.35);border-top:3px solid var(--gold)}
@media(min-width:700px){.nl-how-back{align-items:center;padding:24px}.nl-how{border-radius:24px;border-top:0;border:1px solid rgba(217,189,121,.6);padding:30px 34px}}
.nl-how-top{display:flex;justify-content:space-between;align-items:center}
.nl-how .nl-eyebrow{color:var(--goldd)}
.nl-how-x{width:44px;height:44px;border:0;background:#EFE8DA;border-radius:50%;color:var(--em);display:flex;align-items:center;justify-content:center;cursor:pointer}
.nl-how h2{font-family:var(--display);font-weight:600;font-size:clamp(28px,7vw,36px);line-height:1.08;margin:8px 0 6px}
.nl-how-lead{margin:0 0 18px;font-family:var(--display);font-style:italic;font-size:18px;color:var(--goldd)}
.nl-how-steps{list-style:none;counter-reset:s;margin:0 0 16px;padding:0;display:flex;flex-direction:column;gap:14px}
.nl-how-steps li{counter-increment:s;display:grid;grid-template-columns:36px minmax(0,1fr);gap:2px 12px;align-items:start}
.nl-how-steps li::before{content:counter(s);grid-row:span 2;width:36px;height:36px;border-radius:50%;background:var(--g);color:#1E1606;font:800 15px/36px var(--font-body,Manrope,system-ui);text-align:center;box-shadow:0 4px 10px rgba(156,122,46,.3)}
.nl-how-steps b{font-size:16px;line-height:1.3;padding-top:7px}
.nl-how-steps span{font-size:14.5px;line-height:1.55;color:#3F4A43}
.nl-how-btns{display:flex;flex-direction:column;gap:10px;margin-top:18px}
@media(min-width:700px){.nl-how-btns{flex-direction:row}.nl-how-btns>*{flex:1}}
.nl-bottom{position:fixed;left:0;right:0;bottom:0;z-index:30;display:grid;grid-template-columns:repeat(6,1fr);background:rgba(10,28,20,.97);border-top:1px solid rgba(217,189,121,.25);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
.nl-bottom button{border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:3px;color:#9FA9A2;font-size:11px;font-weight:600;cursor:pointer;padding:4px 0;min-height:48px}
.nl-bottom button[aria-pressed=true]{color:#F3DFA6}
.nl-isfull .nl-bottom,.nl-isfull .nl-head{display:none}
@media(min-width:900px){.nl-bottom{display:none}.nl{padding-bottom:0}}
.nl .maplibregl-ctrl-attrib{font-size:10px}
@media (prefers-reduced-motion: reduce){.nl *,.nl *::before{animation:none!important;transition:none!important}}
`;
