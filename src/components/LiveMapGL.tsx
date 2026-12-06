"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import type { LiveMapData } from "@/lib/live/relay-map";

/**
 * Nearest LIVE (redesign 2026-12-05, owner spec "Find the Gold. Follow the Black. Make your vote count."):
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

/** Recolor the street style to the dark emerald look (owner spec): emerald land, sage roads, blue-green water, pearl labels. */
function emerald(m: MLMap) {
  for (const l of m.getStyle().layers ?? []) {
    const id = l.id;
    try {
      if (l.type === "background") m.setPaintProperty(id, "background-color", C.em);
      else if (l.type === "fill") {
        const c = /water/.test(id) ? "#1D4743" : /park|wood|grass|forest|landcover|landuse|golf|cemetery/.test(id) ? "#15321F" : /building/.test(id) ? "#1A3828" : "#13301F";
        m.setPaintProperty(id, "fill-color", c);
        m.setPaintProperty(id, "fill-pattern", undefined as unknown as string);
        if (/building/.test(id)) m.setPaintProperty(id, "fill-opacity", 0.55);
      } else if (l.type === "fill-extrusion") m.setLayoutProperty(id, "visibility", "none");
      else if (l.type === "line") {
        const c = /water|river|stream|canal/.test(id) ? "#2A5C57" : /motorway|trunk/.test(id) ? "#9DB3A4" : /primary|secondary/.test(id) ? "#7F9A88" : /boundary|admin/.test(id) ? "#476B58" : /rail/.test(id) ? "#3B5A48" : "#5A7666";
        m.setPaintProperty(id, "line-color", c);
        if (/casing/.test(id)) m.setPaintProperty(id, "line-opacity", 0.25);
      } else if (l.type === "symbol") {
        if (/poi|shield|oneway|aerialway/.test(id)) { m.setLayoutProperty(id, "visibility", "none"); continue; }
        m.setPaintProperty(id, "text-color", /water/.test(id) ? "#9CC7C0" : "#F5F3ED");
        m.setPaintProperty(id, "text-halo-color", C.em);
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

  return (
    <div className="nl">
      <header className="nl-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <a href="/" aria-label="Nearest home"><img src="/brand/nearest-wordmark-dark.png" alt="Nearest" className="nl-logo" /></a>
        <span className="nl-live"><i aria-hidden="true" />LIVE</span>
      </header>

      <section className="nl-hero">
        <div className="nl-hero-in">
          <div className="nl-hero-copy">
            <span className="nl-label nl-goldtxt">{data.totals.goldenTotal} GOLDEN CARDS · 199 DFW CITIES</span>
            <h1>Find the Gold.<br />Follow the Black.<br />Make your vote count.</h1>
            <p>Beauty, grooming and self-care. Student-priced. Closer to you.</p>
            <a className="nl-goldbtn nl-desk" href="/vote">Cast your student vote</a>
          </div>
          <div className="nl-cards" aria-hidden="true">
            <div className="nl-card nl-card-gold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/nearest-wordmark-dark.png" alt="" />
              <b>GRANTED</b><small>GOLD EDITION</small><span className="nl-shine" />
            </div>
            <div className="nl-card nl-card-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/nearest-wordmark-dark.png" alt="" />
              <b>GRANTED</b><small>STUDENT EDITION</small>
            </div>
          </div>
          <a className="nl-goldbtn nl-mob" href="/vote">Cast your student vote</a>
        </div>
      </section>

      <section className="nl-stats" aria-label="Campaign totals">
        <div><b><Count n={data.totals.goldenCollected} /> / {data.totals.goldenTotal}</b><span>Golden Cards collected</span></div>
        <div><b><Count n={data.totals.blackActive} /></b><span>Black Cards in circulation</span></div>
        <div><b><Count n={data.totals.votes} /></b><span>Total student votes</span></div>
        <div><b><Count n={data.totals.citiesReached} /></b><span>Cities reached</span></div>
      </section>

      <main className="nl-wrap">
        <div className="nl-explore">
          <h2>Explore Nearest LIVE</h2>
          <select value={region} onChange={(e) => setArea(e.target.value as "DFW" | "Texas")} aria-label="Region"><option value="DFW">DFW</option><option value="Texas">Texas</option></select>
        </div>
        <form onSubmit={search} className="nl-search">
          <input value={q} onChange={(e) => setQ(e.target.value)} list="nl-cities" placeholder="Search city or ZIP code" aria-label="Search a city or ZIP code" />
          <datalist id="nl-cities">{proCities.map((n) => <option key={n} value={n} />)}</datalist>
          <button type="submit">Search</button>
        </form>
        {msg && <p className="nl-note">{msg}</p>}

        <div ref={mapTop} className="nl-anchor" />
        <nav className="nl-tabs" aria-label="Nearest LIVE sections">
          {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => go(k)}>{l}</button>)}
        </nav>

        <div className="nl-map">
          <div ref={box} style={{ position: "absolute", inset: 0 }} />
          <span className="nl-region">{region === "DFW" ? "DALLAS–FORT WORTH" : "TEXAS"}</span>
          <div className="nl-ctrl">
            <button type="button" aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>−</button>
            <button type="button" aria-label="Reset map view" onClick={() => setArea(region)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="6" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></svg></button>
          </div>
          {failed && <div className="nl-fail">The street map couldn&apos;t load right now. Check your connection and refresh the page.</div>}
        </div>
        <div className="nl-legend">
          {legend[tab].map(([k, l]) => <span key={k + l}><i className={`lg-${k}`} />{l}</span>)}
          <span className="nl-note">Cities only — never where a person is. Cards aren&apos;t GPS-tracked.</span>
        </div>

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
              <button type="button" className="nl-goldbtn" onClick={() => go("pros")}>Explore professional opportunities</button>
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
      </main>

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
.nl{--em:#10271D;--em2:#1C412E;--pearl:#F5F3ED;--white:#FFFDFA;--gold:#D9BD79;--black:#090C0A;--sage:#E3EDE0;--line:#DEDAD0;--muted:#5F6B63;
  background:var(--pearl);color:var(--em);min-height:100vh;font-family:var(--font-body,Manrope,system-ui);padding-bottom:84px}
.nl *{box-sizing:border-box}
.nl-head{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;background:var(--pearl);border-bottom:1px solid var(--line)}
.nl-logo{height:34px;width:auto;display:block}
.nl-live{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:800;letter-spacing:.22em;color:var(--em2)}
.nl-live i{width:8px;height:8px;border-radius:50%;background:#2E9E62;box-shadow:0 0 0 0 rgba(46,158,98,.6);animation:nlpulse 2s infinite}
@keyframes nlpulse{0%{box-shadow:0 0 0 0 rgba(46,158,98,.55)}70%{box-shadow:0 0 0 9px rgba(46,158,98,0)}100%{box-shadow:0 0 0 0 rgba(46,158,98,0)}}
.nl-label{font-size:11.5px;letter-spacing:.24em;font-weight:800;color:var(--em2);text-transform:uppercase}
.nl-goldtxt{color:var(--gold)}
.nl-hero{background:radial-gradient(120% 90% at 85% 10%,#2A5A41 0%,var(--em2) 35%,var(--em) 75%);color:var(--white)}
.nl-hero-in{max-width:1120px;margin:0 auto;padding:36px 20px 34px;display:grid;gap:26px}
.nl-hero h1{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:clamp(38px,8.5vw,66px);line-height:1.02;margin:12px 0 14px;color:var(--white)}
.nl-hero p{margin:0;font-size:16.5px;color:#D8E2DA;max-width:440px}
.nl-cards{position:relative;height:200px;max-width:440px;width:100%;margin:0 auto}
.nl-card{position:absolute;width:62%;aspect-ratio:1.586;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;overflow:hidden;box-shadow:0 22px 40px rgba(0,0,0,.45),0 2px 0 rgba(255,255,255,.08) inset}
.nl-card img{position:absolute;top:14px;left:16px;height:22%;width:auto}
.nl-card b{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:600;font-size:clamp(18px,4.6vw,26px);letter-spacing:.12em}
.nl-card small{font-size:8.5px;letter-spacing:.32em;font-weight:700}
.nl-card-gold{left:0;top:18px;transform:rotate(-8deg);background:linear-gradient(125deg,#9C7A2E 0%,#E9D08C 26%,#C9A24E 48%,#F6E6B4 64%,#B48A36 84%,#E2C473 100%);color:#2A2210;z-index:2;animation:nlfloat 6s ease-in-out infinite}
.nl-card-black{right:0;top:12px;transform:rotate(7deg);background:linear-gradient(150deg,#1D1F1E 0%,#0A0C0B 50%,#202221 72%,#080908 100%);color:#E9E6DF;border:1px solid #2C2F2D;animation:nlfloat2 7s ease-in-out infinite}
.nl-card-black img{filter:brightness(0) invert(.9)}
.nl-card-black small{color:#B5B2AA}
.nl-shine{position:absolute;inset:-40%;background:linear-gradient(115deg,transparent 42%,rgba(255,255,255,.55) 50%,transparent 58%);transform:translateX(-60%);animation:nlshine 5.5s ease-in-out infinite}
@keyframes nlshine{0%,55%{transform:translateX(-60%)}85%,100%{transform:translateX(60%)}}
@keyframes nlfloat{0%,100%{transform:rotate(-8deg) translateY(0)}50%{transform:rotate(-8deg) translateY(-6px)}}
@keyframes nlfloat2{0%,100%{transform:rotate(7deg) translateY(0)}50%{transform:rotate(7deg) translateY(-4px)}}
.nl-goldbtn{display:block;text-align:center;background:var(--gold);color:var(--em);border:0;border-radius:12px;padding:14px 18px;font-weight:800;font-size:15px;text-decoration:none;cursor:pointer;transition:transform .15s,box-shadow .15s}
.nl-goldbtn:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,0,0,.18)}
.nl-goldbtn.wide,.nl-btn.wide{width:100%;margin-top:6px}
.nl-desk{display:none}
@media(min-width:880px){.nl-hero-in{grid-template-columns:1.05fr 1fr;align-items:center;padding:56px 24px}.nl-desk{display:inline-block;margin-top:24px}.nl-mob{display:none}.nl-cards{height:250px}}
.nl-stats{display:grid;grid-template-columns:repeat(2,1fr);background:var(--white);border-bottom:1px solid var(--line)}
.nl-stats div{display:flex;flex-direction:column;align-items:center;text-align:center;padding:20px 10px;border-right:1px solid var(--line);border-bottom:1px solid var(--line)}
.nl-stats div:nth-child(2n){border-right:0}
.nl-stats b{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:clamp(30px,7vw,44px);line-height:1}
.nl-stats span{font-size:12.5px;color:var(--muted);margin-top:6px}
@media(min-width:880px){.nl-stats{grid-template-columns:repeat(4,1fr);max-width:1120px;margin:0 auto;border:0}.nl-stats div{border-bottom:0;border-right:1px solid var(--line)!important}.nl-stats div:last-child{border-right:0!important}}
.nl-wrap{max-width:1120px;margin:0 auto;padding:26px 18px 30px;display:flex;flex-direction:column;gap:12px}
.nl-explore{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.nl-explore h2,.nl-h{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:clamp(28px,6vw,40px);line-height:1.08;margin:0;color:var(--em)}
.nl-h.light{color:var(--white)}
.nl-explore select,.nl-f select,.nl-f input,.nl-f textarea{border:1px solid var(--line);background:var(--white);color:var(--em);border-radius:10px;padding:10px 12px;font:15px var(--font-body,Manrope,system-ui)}
.nl-search{display:flex;gap:8px}
.nl-search input{flex:1;min-width:0;border:1px solid var(--line);background:var(--white);border-radius:12px;padding:13px 14px;font-size:16px;color:var(--em)}
.nl-search button,.nl-btn{background:var(--em2);color:var(--white);border:0;border-radius:12px;padding:12px 18px;font-weight:800;font-size:14.5px;cursor:pointer;text-decoration:none;text-align:center;display:inline-block;transition:background .15s}
.nl-btn:hover,.nl-search button:hover{background:var(--em)}
.nl-btn.ghost{background:transparent;color:var(--em2);border:1.5px solid var(--em2)}
.nl-anchor{scroll-margin-top:8px}
.nl-tabs{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:4px 0;margin-top:6px;-webkit-overflow-scrolling:touch}
.nl-tabs::-webkit-scrollbar{display:none}
.nl-tabs button{flex:0 0 auto;border:1px solid var(--line);background:var(--pearl);color:var(--em2);border-radius:999px;padding:10px 16px;font-weight:700;font-size:14px;cursor:pointer;transition:background .2s,color .2s}
.nl-tabs button[aria-pressed=true]{background:var(--em2);color:var(--white);border-color:var(--em2)}
.nl-map{position:relative;height:min(52vh,380px);min-height:340px;border-radius:20px;overflow:hidden;background:var(--em);box-shadow:0 10px 30px rgba(16,39,29,.18)}
@media(min-width:880px){.nl-map{height:560px}}
.nl-region{position:absolute;top:12px;left:12px;z-index:2;background:rgba(9,12,10,.55);color:var(--pearl);font-size:11px;letter-spacing:.2em;font-weight:700;padding:7px 11px;border-radius:8px;pointer-events:none}
.nl-ctrl{position:absolute;top:12px;right:12px;z-index:2;display:flex;flex-direction:column;gap:6px}
.nl-ctrl button{width:38px;height:38px;border-radius:10px;border:0;background:var(--white);color:var(--em);font-size:20px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.nl-fail{position:absolute;inset:auto 12px 12px 12px;z-index:3;background:var(--white);border-radius:12px;padding:10px 12px;font-size:13px}
.nl-mk{border:0;background:none;padding:0;cursor:pointer;transition:transform .2s}
.nl-mk:hover{transform:scale(1.08)}
.nl-mk-gold,.nl-mk-black,.nl-mk-blue,.nl-mk-plus,.nl-mk-vote{display:flex;align-items:center;justify-content:center;border-radius:50%;box-shadow:0 0 0 5px rgba(255,255,255,.08),0 3px 10px rgba(0,0,0,.4)}
.nl-mk-gold{width:34px;height:34px;background:linear-gradient(135deg,#B8923F,#F0DB9C 50%,#C9A24E);border:2px solid #F5F3ED}
.nl-mk-black{width:32px;height:32px;background:#090C0A;border:2px solid #E9E6DF;border-radius:9px}
.nl-mk-blue{width:30px;height:30px;background:#5B83A6;border:2px solid #F5F3ED}
.nl-mk-plus{width:28px;height:28px;background:#F5F3ED;color:#10271D;font:800 17px/1 Manrope,system-ui;border:1.5px solid #C9C4B8}
.nl-mk-vote{background:#2E7D4F;color:#fff;font:800 12px Manrope,system-ui;border:2px solid #E3EDE0}
.nl-legend{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:12.5px;color:#3F4A43;align-items:center}
.nl-legend span,.nl-ways span{display:inline-flex;align-items:center;gap:7px}
.nl i[class^=lg-]{display:inline-block;width:12px;height:12px;border-radius:50%;flex:0 0 auto}
.nl .lg-gold{background:linear-gradient(135deg,#B8923F,#F0DB9C,#C9A24E)}.nl .lg-black{background:#090C0A;border-radius:3px!important}.nl .lg-vote{background:#2E7D4F}.nl .lg-blue{background:#5B83A6}.nl .lg-plus{background:#F5F3ED;border:1.5px solid #9C978B}.nl .lg-plain{background:#C9C4B8}
.nl-note{font-size:12.5px;color:var(--muted);margin:0}
.nl-city{background:var(--white);border:1px solid var(--line);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;animation:nlin .25s ease}
@keyframes nlin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.nl-city-top{display:flex;justify-content:space-between;align-items:center}
.nl-city h3{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:28px;margin:0}
.nl-x{border:0;background:none;font-size:26px;color:var(--muted);cursor:pointer;line-height:1}
.nl-city-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
@media(min-width:720px){.nl-city-grid{grid-template-columns:repeat(5,1fr)}}
.nl-city-grid div,.nl-quad div{display:flex;flex-direction:column;gap:2px}
.nl-city-grid b,.nl-quad b{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:28px;line-height:1.05}
.nl-city-grid span,.nl-quad span{font-size:12.5px;color:var(--muted)}
.nl-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.nl-row.between{justify-content:space-between}
.nl-sec{display:flex;flex-direction:column;gap:12px;margin-top:14px;animation:nlin .3s ease}
.nl-sub{margin:0 0 4px;color:#3F4A43;font-size:15.5px}
.nl-two{display:grid;gap:12px}
@media(min-width:880px){.nl-two{grid-template-columns:1fr 1fr;align-items:start}}
.nl .col{display:flex;flex-direction:column;gap:12px}
.nl-panel{background:var(--white);border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px}
.nl-panel.on{border-color:var(--em2);box-shadow:0 0 0 2px var(--sage)}
.nl-panel h3{margin:0;font-size:19px;font-weight:800;color:var(--em)}
.nl-panel h4{margin:6px 0 0;font-size:14px}
.nl-panel p{margin:0;color:#3F4A43;font-size:14.5px}
.nl-goldpanel{background:linear-gradient(180deg,#FFFDFA,#FBF5E6);border-color:#EADBB0}
.nl-blackpanel{border-left:4px solid var(--black)}
.nl-empanel{background:var(--em2);border-color:var(--em2);color:var(--white)}
.nl-empanel p{color:#D8E2DA}
.nl-ways{display:grid;grid-template-columns:1fr auto;gap:0}
.nl-ways span,.nl-ways b{padding:11px 0;border-bottom:1px solid #ECE8DF;font-size:15px}
.nl-ways b{text-align:right;font-weight:800}
.nl-ways .strong{font-weight:800;border-bottom:0}
.nl-pill{font-size:12px;font-weight:700;border-radius:999px;padding:5px 11px;background:var(--sage);color:var(--em2)}
.nl-pill.gold{background:#F3E7C4;color:#7A5B12}.nl-pill.warn{background:#FFF1D2;color:#7A5B00}
.nl-big{font-family:var(--font-display,'Bodoni Moda',serif);font-weight:500;font-size:30px}
.nl-bar{display:block;height:5px;border-radius:99px;background:#E7E3D9;overflow:hidden}
.nl-bar i{display:block;height:100%;background:#2E7D4F;border-radius:99px;transition:width .8s ease}
.nl-bar.gold i{background:linear-gradient(90deg,#B8923F,#F0DB9C,#C9A24E)}
.nl-grid25{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:6px}
.nl-mini{position:relative;aspect-ratio:1.586;border-radius:7px;background:linear-gradient(135deg,#EFE6CC,#F8F2E1);border:1px dashed #D9C892;display:flex;align-items:center;justify-content:center;font:700 11px Manrope,system-ui;color:#A8935A}
.nl-mini.got{background:linear-gradient(125deg,#9C7A2E,#E9D08C 30%,#C9A24E 55%,#F6E6B4 72%,#B48A36);border:1px solid #B8923F;color:#2A2210;box-shadow:0 3px 8px rgba(156,122,46,.35)}
.nl-mini em{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:var(--em2);color:#fff;font:800 11px/18px Manrope,system-ui;text-align:center;font-style:normal}
.nl-li{display:flex;flex-direction:column;gap:2px;text-align:left;border:1px solid #ECE8DF;background:var(--pearl);border-radius:12px;padding:11px 13px;cursor:pointer;color:var(--em)}
.nl-li span{font-size:12.5px;color:var(--muted)}
.nl-f{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:700;color:var(--em)}
.nl-f.grow{flex:1 1 180px}
.nl-detail{display:flex;flex-direction:column;gap:10px;border-top:1px solid #ECE8DF;padding-top:10px}
.nl-kv{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;font-size:14px}.nl-kv span{color:var(--muted)}
.nl-thin{font-weight:400;font-size:13px;color:var(--muted)}
.nl-time{list-style:none;margin:4px 0 0;padding:0 0 0 18px;border-left:1.5px solid #CFE0D4;display:flex;flex-direction:column;gap:12px}
.nl-time li{position:relative;font-size:14px}
.nl-time li::before{content:"";position:absolute;left:-24.5px;top:4px;width:10px;height:10px;border-radius:50%;background:#fff;border:2px solid #2E7D4F}
.nl-time li.now::before{background:#2E7D4F}
.nl-time span{display:block;font-size:12px;color:var(--muted)}
.nl-quad{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
.nl-quad.three{grid-template-columns:repeat(3,1fr)}
.nl .ok{color:#2E7D4F}.nl .bad{color:#B3261E}
.nl-trend{display:flex;flex-direction:column;gap:5px;border:0;background:none;padding:8px 0;border-bottom:1px solid #ECE8DF;text-align:left;cursor:pointer;color:var(--em);font-size:14.5px}
.nl-cardsgrid{display:grid;gap:12px}
@media(min-width:720px){.nl-cardsgrid{grid-template-columns:1fr 1fr}}
.nl blockquote{font-family:var(--font-display,'Bodoni Moda',serif);font-style:italic;margin:0;color:#3F4A43}
.nl-benefits{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
@media(min-width:880px){.nl-benefits{grid-template-columns:repeat(4,1fr)}}
.nl-benefits div{background:var(--sage);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:4px}
.nl-benefits b{font-size:15px;color:var(--em)}.nl-benefits span{font-size:13px;color:#3F4A43}
.nl-catlist{display:flex;flex-direction:column}
.nl-cat{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-bottom:1px solid #ECE8DF}
.nl-cap{display:flex;gap:3px}
.nl-cap i{flex:1;height:6px;border-radius:3px}
.nl-cap i.f{background:#B3261E}.nl-cap i.o{background:#2E7D4F}
.nl-join{background:var(--em2);color:#fff;border:0;border-radius:999px;padding:7px 16px;font-weight:800;font-size:13px;text-decoration:none;cursor:pointer}
.nl-join.full{background:#EFEDE7;color:#9A958A;cursor:not-allowed}
.nl-ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:14.5px}
.nl-lost{border:1px solid #B3261E;color:#B3261E;background:transparent;border-radius:999px;padding:10px;font-weight:800;cursor:pointer}
.nl-lostbox{display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:14px;padding:12px}
.nl-ok{background:#E3F2E8;color:#1F6B3E;border-radius:12px;padding:10px;font-size:13px;margin:0}
.nl-warn{background:#FFF4D6;border-radius:10px;padding:8px 10px;font-size:13px;margin:0}
.nl-bottom{position:fixed;left:0;right:0;bottom:0;z-index:30;display:grid;grid-template-columns:repeat(6,1fr);background:var(--white);border-top:1px solid var(--line);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
.nl-bottom button{border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:3px;color:#8A928C;font-size:11px;font-weight:600;cursor:pointer;padding:4px 0}
.nl-bottom button[aria-pressed=true]{color:var(--em2)}
@media(min-width:880px){.nl-bottom{display:none}.nl{padding-bottom:0}}
.nl .maplibregl-ctrl-attrib{font-size:10px}
@media (prefers-reduced-motion: reduce){.nl *,.nl *::before{animation:none!important;transition:none!important}}
`;
