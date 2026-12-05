"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import type { LiveMapData } from "@/lib/live/relay-map";

/**
 * Nearest LIVE (2026-12-03, owner): a REAL street map — MapLibre GL with OpenFreeMap street tiles (free, no key):
 * actual roads, highways, lakes and city names, pinch/zoom/pan, tappable markers. Four views over one map: Find the
 * Gold, Student Votes, Community Locations, Open Spots. Polls /api/live/map every 15 s. If the street tiles can't
 * load, the page says so — it never swaps in a decorative picture.
 */
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DFW: [number, number] = [-96.95, 32.92];
const TEXAS: [[number, number], [number, number]] = [[-106.7, 25.8], [-93.5, 36.6]];
type Tab = "gold" | "votes" | "places" | "spots";
const TABS: [Tab, string][] = [["gold", "Find the Gold"], ["votes", "Student Votes"], ["places", "Community Locations"], ["spots", "Open Spots for Pros"]];
const GOLD = "#C9A227", PLAT = "#9AA3AE";
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "—");
const left = (iso: string | null, now: number) => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "time's up";
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left to pass it` : `${h}h ${m}m left to pass it`;
};

function el(html: string, title: string) {
  const d = document.createElement("button");
  d.type = "button";
  d.setAttribute("aria-label", title);
  d.style.cssText = "border:0;background:none;padding:0;cursor:pointer";
  d.innerHTML = html;
  return d;
}

/** "Report this card" — lost, damaged or the tap isn't working (2026-12-04). Goes to Nearest; nothing is public. */
function LostReport({ cardId, label }: { cardId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("lost");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (msg.ok) return <p className="nlive-ok">{msg.ok}</p>;
  if (!open) return <button type="button" className="nlive-lost" onClick={() => setOpen(true)}>Report this card lost</button>;
  async function send() {
    setBusy(true);
    const r = await fetch("/api/live/lost", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardId, what, note, contact }) }).then((x) => x.json()).catch(() => ({ error: "Couldn't send — try again." }));
    setMsg(r); setBusy(false);
  }
  return (
    <div className="nlive-lostbox">
      <b>Report {label}</b>
      <label className="nlive-f">What happened?
        <select value={what} onChange={(e) => setWhat(e.target.value)}><option value="lost">It's lost</option><option value="damaged">It's damaged</option><option value="not_working">The tap isn't working</option><option value="other">Something else</option></select>
      </label>
      <label className="nlive-f">Anything we should know? (optional)<textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <label className="nlive-f">Your email or phone, if we can reach you (optional, private)<input value={contact} maxLength={120} onChange={(e) => setContact(e.target.value)} /></label>
      <button type="button" className="nlive-dir" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
      {msg.error && <p className="nlive-warn">{msg.error}</p>}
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
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("gold");
  const [sel, setSel] = useState<string | null>(null);
  const [near, setNear] = useState<{ name: string; point: [number, number] } | null>(null);
  const [cardFilter, setCardFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("live");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Map
  useEffect(() => {
    let gone = false;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (gone || !box.current) return;
      const m = new ml.Map({ container: box.current, style: STYLE, center: DFW, zoom: 8.6, attributionControl: { compact: true }, cooperativeGestures: false });
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      m.on("load", () => { setReady(true); m.addSource("journey", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "journey", type: "line", source: "journey", paint: { "line-color": GOLD, "line-width": 3, "line-dasharray": [2, 2] } }); });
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

  const cards = useMemo(() => data.cards.filter((c) => (cardFilter === "all" || c.id === cardFilter) && (statusFilter === "all" || (statusFilter === "live" ? c.state !== "retired" : c.state === statusFilter))), [data, cardFilter, statusFilter]);
  const selected = data.cards.find((c) => c.id === sel) ?? null;

  // Markers for the current view
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      markers.current.forEach((k) => k.remove());
      markers.current = [];
      const add = (pt: [number, number], node: HTMLElement) => markers.current.push(new ml.Marker({ element: node }).setLngLat(pt).addTo(m));
      if (tab === "gold") for (const c of cards) {
        if (!c.point) continue;
        const color = c.state === "active" ? (c.audience === "pro" ? PLAT : GOLD) : "#B9B4AA";
        const node = el(`<span style="display:flex;align-items:center;gap:4px;background:#fff;border:2px solid ${color};border-radius:999px;padding:3px 9px 3px 3px;box-shadow:0 2px 6px rgba(0,0,0,.25);font:700 12px Manrope,system-ui;color:#111"><span style="width:22px;height:22px;border-radius:50%;background:${color};display:inline-block"></span>${c.label}</span>`, `${c.label}, ${c.stateLabel}`);
        node.onclick = () => setSel(c.id);
        add(c.point, node);
      }
      if (tab === "votes") {
        const list = data.votes.filter((v) => !cat || v.top.includes(cat));
        const max = Math.max(1, ...list.map((v) => v.votes));
        for (const v of list) {
          const s = Math.round(22 + 26 * Math.sqrt(v.votes / max));
          const node = el(`<span style="display:flex;align-items:center;justify-content:center;width:${s}px;height:${s}px;border-radius:50%;background:rgba(17,17,17,.82);border:2px solid #fff;color:#fff;font:700 11px Manrope,system-ui;box-shadow:0 2px 6px rgba(0,0,0,.25)">${v.votes}</span>`, `${v.city}: ${v.votes} votes`);
          node.onclick = () => setSel(`v:${v.city}`);
          add(v.point, node);
        }
      }
      if (tab === "places") for (const p of data.places) {
        const node = el(`<span style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;background:#111;border:2px solid ${p.pickup ? GOLD : "#fff"};box-shadow:0 2px 6px rgba(0,0,0,.25)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6"><path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/></svg></span>`, p.name);
        node.onclick = () => setSel(`p:${p.id}`);
        add(p.point, node);
      }
      if (tab === "spots") for (const s of data.spots) {
        const k = cat ? s.cats.find((x) => x.name === cat) : null;
        const state = k ? k.state : s.open > 0 ? "open" : s.platinum > 0 ? "platinum" : "full";
        const color = state === "open" ? "#2E7D4F" : state === "platinum" ? PLAT : "#B3261E";
        const node = el(`<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span>`, `${s.city}: ${state}`);
        node.onclick = () => setSel(`s:${s.city}`);
        add(s.point, node);
      }
    })();
  }, [tab, cards, data, cat, ready]);

  // Journey line for the selected card
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const src = m.getSource("journey") as { setData?: (d: unknown) => void } | undefined;
    const pts = tab === "gold" && selected ? selected.journey.map((j) => j.point).filter((p): p is [number, number] => !!p) : [];
    src?.setData?.({ type: "FeatureCollection", features: pts.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } }] : [] });
    if (pts.length > 1) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 70, maxZoom: 11 }); }
    else if (selected?.point) m.flyTo({ center: selected.point, zoom: Math.max(m.getZoom(), 10) });
  }, [selected, tab, ready]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setMsg("");
    const r = await fetch(`/api/live/where?q=${encodeURIComponent(q)}`);
    const j = await r.json();
    if (!r.ok) { setMsg(j.error ?? "Not found."); return; }
    map.current?.flyTo({ center: j.point, zoom: j.zoom });
    setMsg(j.name); setNear({ name: j.name, point: j.point });
  }

  const cityNames = useMemo(() => [...new Set([...data.spots.map((s) => s.city), ...data.votes.map((v) => v.city)])].sort(), [data]);
  const vSel = sel?.startsWith("v:") ? data.votes.find((v) => `v:${v.city}` === sel) : null;
  const pSel = sel?.startsWith("p:") ? data.places.find((p) => `p:${p.id}` === sel) : null;
  const sSel = sel?.startsWith("s:") ? data.spots.find((s) => `s:${s.city}` === sel) : null;

  return (
    <div className="nlive">
      <header className="nlive-head">
        <span className="nlive-eyebrow">NEAREST LIVE</span>
        <h1>Find the Gold. Bring Student Prices to Your City.</h1>
        <p>Follow the Nearest Gold Cards as they travel across Texas. See where students are voting to bring affordable beauty, grooming and self-care services into their communities.</p>
      </header>
      <div className="nlive-stats">
        <div><b>{data.totals.cardsActive}</b><span>Cards active</span></div>
        <div><b>{data.totals.giftsLeft}</b><span>Gifts remaining</span></div>
        <div><b>{data.totals.citiesReached}</b><span>Cities reached</span></div>
        <div><b>{data.totals.votes}</b><span>Student votes</span></div>
      </div>
      <nav className="nlive-tabs" aria-label="Map views">
        {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); setSel(null); setCat(""); }}>{l}</button>)}
      </nav>
      <div className="nlive-tools">
        <form onSubmit={search} className="nlive-search">
          <input value={q} onChange={(e) => setQ(e.target.value)} list="nlive-cities" placeholder="Search a city or ZIP" aria-label="Search a city or ZIP" />
          <datalist id="nlive-cities">{cityNames.map((n) => <option key={n} value={n} />)}</datalist>
          <button type="submit">Go</button>
        </form>
        <button type="button" onClick={() => map.current?.flyTo({ center: DFW, zoom: 8.6 })}>DFW</button>
        <button type="button" onClick={() => map.current?.fitBounds(TEXAS, { padding: 20 })}>All of Texas</button>
        {tab === "gold" && <>
          <select value={cardFilter} onChange={(e) => { setCardFilter(e.target.value); setSel(e.target.value === "all" ? null : e.target.value); }} aria-label="Card">
            <option value="all">All cards</option>{data.cards.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status">
            <option value="live">Not retired</option><option value="all">All</option><option value="active">Active</option><option value="paused">Paused</option><option value="inactive">Inactive</option><option value="maxed">Maxed out</option><option value="retired">Retired</option>
          </select>
        </>}
        {(tab === "votes" || tab === "spots") && <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Service">
          <option value="">All services</option>{data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>}
        {msg && <span className="nlive-msg">{msg}</span>}
      </div>
      <div className="nlive-map">
        <div ref={box} style={{ position: "absolute", inset: 0 }} />
        {failed && <div className="nlive-fail">The street map couldn&apos;t load right now. Check your connection and refresh the page.</div>}
      </div>
      <div className="nlive-legend">
        {tab === "gold" && <><span><i style={{ background: GOLD }} /> Gold Card (students)</span><span><i style={{ background: PLAT }} /> Platinum Card (professionals)</span><span><i style={{ background: "#B9B4AA" }} /> Inactive / maxed out</span><span className="nlive-note">Markers show the city of the last confirmed claim or the pickup where a card is waiting — never where a person is. Cards aren&apos;t GPS-tracked.</span></>}
        {tab === "votes" && <span className="nlive-note">Circles = student votes in that city (cities with at least 3 votes). Students vote for the services they want nearby — not prices.</span>}
        {tab === "places" && <><span><i style={{ background: "#111", border: "2px solid #fff" }} /> Community business</span><span><i style={{ background: "#111", border: `2px solid ${GOLD}` }} /> GRANTED card pickup</span></>}
        {tab === "spots" && <><span><i style={{ background: "#2E7D4F" }} /> Open</span><span><i style={{ background: PLAT }} /> Platinum Card only</span><span><i style={{ background: "#B3261E" }} /> Full (10 of 10)</span></>}
      </div>

      <section className="nlive-panel" aria-live="polite">
        {tab === "gold" && !selected && (
          <div className="nlive-list">
            {cards.length === 0 && <p>No Gold or Platinum cards are out yet. Check back soon.</p>}
            {near && (() => {
              const pick = cards.filter((c) => c.available && c.point).map((c) => ({ c, mi: miles(near.point, c.point!) })).sort((x, y) => x.mi - y.mi).slice(0, 5);
              return <><h3 style={{ margin: "4px 0" }}>Waiting at pickups near {near.name}</h3>
                {pick.length === 0 && <p>No cards are waiting at a store yet. Check back soon.</p>}
                {pick.map(({ c, mi }) => <button key={`n-${c.id}`} type="button" onClick={() => setSel(c.id)}><b>{c.label}</b> <em className="st-active">Available for pickup</em><span>{c.waitingAt ?? "A pickup"} · {mi < 0.1 ? "here" : `${mi.toFixed(1)} mi`}</span></button>)}
                <h3 style={{ margin: "10px 0 4px" }}>All cards</h3></>;
            })()}
            {cards.map((c) => <button key={c.id} type="button" onClick={() => setSel(c.id)}><b>{c.label}</b> <em className={c.available ? "st-active" : `st-${c.state}`}>{c.available ? "Available for pickup" : c.state === "active" && c.claimed > 0 ? "Circulating" : c.stateLabel}</em><span>{c.claimed} of {c.total} claims · {c.available ? `waiting at ${c.waitingAt}` : c.lastCity ? `last registered location: ${c.lastCity}` : c.launchCity ? `starting in ${c.launchCity}` : ""}</span></button>)}
          </div>
        )}
        {tab === "gold" && selected && (
          <div className="nlive-detail">
            <button type="button" className="nlive-back" onClick={() => { setSel(null); setCardFilter("all"); }}>← All cards</button>
            <h2>{selected.label} <em className={selected.available ? "st-active" : `st-${selected.state}`}>{selected.available ? "Available for pickup" : selected.state === "active" && selected.claimed > 0 ? "Circulating" : selected.stateLabel}</em></h2>
            <div className="nlive-kv">
              <span>Card</span><b>{selected.audience === "pro" ? "Platinum — professionals" : "Gold — students"}</b>
              <span>Started</span><b>{selected.launchCity ? `${selected.launchCity}, TX` : "—"}</b>
              <span>Total claims</span><b>{selected.claimed} of {selected.total} · {selected.remaining} left</b>
              {selected.lastCity ? <><span>Last registered location</span><b>{selected.lastCity} · {fmt(selected.lastAt)}</b></> : <><span>Journey</span><b>JOURNEY NOT STARTED</b></>}
              {selected.available && selected.waitingAt && <><span>Waiting at</span><b>{selected.waitingAt}{selected.waitingAddress ? <><br /><span style={{ fontWeight: 400 }}>{selected.waitingAddress}</span></> : null}</b></>}
              {selected.state === "active" && left(selected.countdown, now) && <><span>Circulation</span><b>{left(selected.countdown, now)}</b></>}
            </div>
            {selected.state === "inactive" && <p className="nlive-warn">This card stopped moving. Nearest will decide where the relay continues.</p>}
            {selected.replacedBy && <p className="nlive-warn">The relay continues on {selected.replacedBy}.</p>}
            {selected.available && selected.directions && <a className="nlive-dir" href={selected.directions} target="_blank" rel="noreferrer">Get directions</a>}
            {selected.available && <p className="nlive-note">At the store, scan the Nearest QR by the counter. The card stays with the employee until it&apos;s released to you.</p>}
            <h3>Journey</h3>
            <ol className="nlive-journey">{selected.journey.map((j, i) => <li key={i}><b>{j.event}</b>{j.city ? ` — ${j.city}` : ""}<span>{j.who ? `${j.who} · ` : ""}{fmt(j.at)}</span></li>)}</ol>
            <p className="nlive-note">Lines connect claim cities in order — not driving routes. The last registered location is where the card was last claimed, not where it is now.</p>
            <LostReport key={selected.id} cardId={selected.id} label={selected.label} />
          </div>
        )}
        {tab === "votes" && (vSel
          ? <div className="nlive-detail"><button type="button" className="nlive-back" onClick={() => setSel(null)}>← All cities</button><h2>{vSel.city}</h2><div className="nlive-kv"><span>Student votes</span><b>{vSel.votes}</b><span>Most wanted</span><b>{vSel.top.join(", ") || "—"}</b></div></div>
          : <div className="nlive-list">{data.votes.length === 0 && <p>Votes show here once a city has at least 3.</p>}{data.votes.filter((v) => !cat || v.top.includes(cat)).slice(0, 30).map((v) => <button key={v.city} type="button" onClick={() => { setSel(`v:${v.city}`); map.current?.flyTo({ center: v.point, zoom: 11 }); }}><b>{v.city}</b><span>{v.votes} votes · {v.top.join(", ")}</span></button>)}</div>)}
        {tab === "places" && (pSel
          ? <div className="nlive-detail"><button type="button" className="nlive-back" onClick={() => setSel(null)}>← All locations</button><h2>{pSel.name}</h2><div className="nlive-kv"><span>Kind</span><b>{pSel.kind ?? "Community business"}</b><span>Address</span><b>{pSel.address ?? pSel.city ?? "—"}</b>{pSel.pickup && <><span>GRANTED card pickup</span><b>Yes — a card may be waiting here</b></>}</div>{pSel.comment && <blockquote>&ldquo;{pSel.comment}&rdquo;</blockquote>}<p className="nlive-note">Showing our posters doesn&apos;t mean a card is waiting here.</p></div>
          : <div className="nlive-list">{data.places.length === 0 && <p>Participating businesses show here once they agree to be listed.</p>}{data.places.map((p) => <button key={p.id} type="button" onClick={() => { setSel(`p:${p.id}`); map.current?.flyTo({ center: p.point, zoom: 14 }); }}><b>{p.name}</b><span>{[p.kind, p.city].filter(Boolean).join(" · ")}{p.pickup ? " · card pickup" : ""}</span></button>)}</div>)}
        {tab === "spots" && (sSel
          ? <div className="nlive-detail"><button type="button" className="nlive-back" onClick={() => setSel(null)}>← All cities</button><h2>{sSel.city}</h2>
              <div className="nlive-spots">{sSel.cats.map((k) => <span key={k.name} className={`sp-${k.state}`}><b>{k.name}</b>{k.state === "full" ? "Full — 10 of 10" : k.state === "platinum" ? `Platinum Card only · ${k.taken} of 10` : `Open · ${k.taken} taken`}</span>)}</div>
              <p className="nlive-note">Every city and service opens with 5 spots. A Platinum Card guarantees one of the next spots — never past 10. Pass a Platinum Card only to a professional whose service still has room.</p></div>
          : <div className="nlive-list"><p className="nlive-note">Tap a city to see which services are open, Platinum-only or full.</p></div>)}
      </section>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.nlive{background:#F6F4F0;color:#111;min-height:100vh;font-family:var(--font-body,Manrope,system-ui);padding:18px 14px 40px;max-width:1100px;margin:0 auto}
.nlive-head h1{font-family:var(--font-display,'Bodoni Moda',serif);font-size:clamp(26px,5vw,40px);line-height:1.08;margin:4px 0 6px}
.nlive-head p{margin:0;color:#4A4740;font-size:15px;max-width:680px}
.nlive-eyebrow{font-size:12px;letter-spacing:.16em;font-weight:800;color:#8A6D12}
.nlive-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}
.nlive-stats div{background:#fff;border:1px solid #E5E0D6;border-radius:14px;padding:10px;text-align:center;display:flex;flex-direction:column}
.nlive-stats b{font-size:22px}.nlive-stats span{font-size:11px;color:#6B675E}
@media(max-width:560px){.nlive-stats{grid-template-columns:repeat(2,1fr)}}
.nlive-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.nlive-tabs button{border:1px solid #D8D2C6;background:#fff;color:#111;border-radius:999px;padding:8px 14px;font-weight:700;font-size:13px;cursor:pointer}
.nlive-tabs button[aria-pressed=true]{background:#111;color:#fff;border-color:#111}
.nlive-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px}
.nlive-tools button,.nlive-tools select{border:1px solid #D8D2C6;background:#fff;color:#111;border-radius:10px;padding:8px 10px;font-size:13px;font-weight:600}
.nlive-search{display:flex;gap:4px;flex:1 1 220px}.nlive-search input{flex:1;border:1px solid #D8D2C6;border-radius:10px;padding:8px 10px;font-size:14px;background:#fff;color:#111}
.nlive-msg{font-size:12px;color:#6B675E}
.nlive-map{position:relative;height:min(62vh,560px);min-height:360px;border-radius:18px;overflow:hidden;border:1px solid #E5E0D6;background:#E9E6DF}
.nlive-fail{position:absolute;inset:auto 12px 12px 12px;background:#fff;border-radius:12px;padding:10px 12px;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.15)}
.nlive-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#4A4740;margin:8px 2px}
.nlive-legend span{display:inline-flex;align-items:center;gap:5px}.nlive-legend i{display:inline-block;width:12px;height:12px;border-radius:50%}
.nlive-note{font-size:12px;color:#6B675E}
.nlive-panel{background:#fff;border:1px solid #E5E0D6;border-radius:18px;padding:12px 14px;margin-top:6px}
.nlive-list{display:flex;flex-direction:column;gap:6px}
.nlive-list button{text-align:left;border:1px solid #EEE9E0;background:#FBFAF7;border-radius:12px;padding:10px 12px;cursor:pointer;color:#111;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.nlive-list button span{flex-basis:100%;font-size:12px;color:#6B675E}
.nlive-detail h2{font-family:var(--font-display,'Bodoni Moda',serif);font-size:26px;margin:6px 0}
.nlive-detail h3{font-size:14px;margin:12px 0 4px}
.nlive-back{border:0;background:none;color:#8A6D12;font-weight:700;cursor:pointer;padding:0}
.nlive-kv{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:14px}.nlive-kv span{color:#6B675E}
.nlive-lost{display:block;width:100%;margin-top:10px;background:transparent;border:1px solid #B3261E;color:#B3261E;border-radius:999px;padding:10px;font-weight:800;cursor:pointer}
.nlive-lostbox{display:flex;flex-direction:column;gap:8px;margin-top:10px;border:1px solid #E5E0D6;border-radius:14px;padding:12px}
.nlive-f{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:700}.nlive-f select,.nlive-f input,.nlive-f textarea{font:16px Manrope,system-ui;border:1px solid #D6D0C4;border-radius:10px;padding:8px}
.nlive-ok{background:#E3F2E8;color:#1F6B3E;border-radius:12px;padding:10px;font-size:13px;margin-top:10px}
.nlive-dir{display:block;text-align:center;background:#111;color:#fff;border-radius:999px;padding:11px;font-weight:800;text-decoration:none;margin:8px 0}
.nlive-journey{margin:0;padding-left:18px;font-size:14px}.nlive-journey li{margin:4px 0}.nlive-journey span{display:block;font-size:12px;color:#6B675E}
.nlive em{font-style:normal;font-size:11px;font-weight:800;border-radius:999px;padding:2px 8px;background:#EEE;letter-spacing:.04em;text-transform:uppercase}
.nlive .st-active{background:#E3F2E8;color:#1F6B3E}.nlive .st-inactive,.nlive .st-stopped{background:#FBE7E5;color:#9B2C22}.nlive .st-maxed,.nlive .st-paused{background:#FFF4D6;color:#7A5B00}
.nlive-warn{background:#FFF4D6;border-radius:10px;padding:8px 10px;font-size:13px}
.nlive blockquote{font-family:var(--font-display,'Bodoni Moda',serif);font-style:italic;margin:8px 0}
.nlive-spots{display:flex;flex-direction:column;gap:4px}.nlive-spots span{display:flex;justify-content:space-between;gap:10px;font-size:13px;border-radius:8px;padding:6px 8px;background:#F3F7F4}
.nlive-spots .sp-platinum{background:#EEF0F3}.nlive-spots .sp-full{background:#FBE7E5}
`;
