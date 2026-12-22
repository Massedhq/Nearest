"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { activateRelayCard, claimRelayHere, linkRelayCode } from "@/app/relay-actions";

const DENIED = "Location is turned off for usenearest.com. Turn it on (phone Settings → Privacy → Location, or your browser's site settings), then tap again. It's needed to record where the card was passed.";

/** Where the card was handed over — required. Phone location → the nearest city goes on the card's public journey. */
function getSpot(): Promise<{ lat: number; lng: number }> {
  return new Promise((ok, no) => {
    if (!("geolocation" in navigator)) return no(new Error("This browser can't share a location. Open usenearest.com in Safari or Chrome and try again."));
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => no(new Error(e.code === 1 ? DENIED : "We couldn't get your location. Step outside or near a window and tap again.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}

/**
 * The next person claiming a card that's being passed to them. mode "scan": they scanned the card → location → the
 * holder approves. mode "code": backup — the 6-digit code from the holder's screen (+ location).
 */
export function RelayHere({ mode, label, needSpot = true }: { mode: "scan" | "code" | "activate"; label: string; needSpot?: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  async function go() {
    setBusy(true); setMsg({});
    try {
      const spot = mode === "activate" && !needSpot ? null : await getSpot();
      const r = mode === "activate" ? await activateRelayCard(spot) : mode === "scan" ? await claimRelayHere(spot!) : await linkRelayCode(code, spot!);
      setMsg(r);
      if (r.ok) router.refresh();
    } catch (e) { setMsg({ error: (e as Error).message }); }
    setBusy(false);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {mode === "code" && (
        <div className="field"><label htmlFor="relay-code">6-digit code</label>
          <input id="relay-code" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        </div>
      )}
      {(mode !== "activate" || needSpot) && <span className="xs muted">Where are you right now? This adds the stop to {label}&apos;s journey. Only the city is shown publicly.</span>}
      <button className="btn" type="button" onClick={go} disabled={busy || (mode === "code" && code.length !== 6)}>{busy ? (mode === "activate" && !needSpot ? "Activating…" : "Getting your location…") : mode === "activate" ? (needSpot ? "Use my location and activate" : "Activate my card") : mode === "scan" ? "Use my location" : "Use my location and claim"}</button>
      {msg.error && <p className="err" role="alert">{msg.error}</p>}
      {msg.ok && <p className="small" role="status" style={{ color: "#9FD8B8", margin: 0 }}>{msg.ok}</p>}
    </div>
  );
}
