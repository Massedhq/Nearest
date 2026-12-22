"use client";
import { useEffect, useRef, useState } from "react";
import { readCardTap } from "@/app/card-tap-actions";

export type CardFill = { number: string; dots: number; token: string };

/* Web NFC isn't in TypeScript's DOM types yet. */
type NdefRecord = { recordType: string; data?: DataView; encoding?: string };
type NdefEvent = { message: { records: NdefRecord[] } };
type NdefReader = { scan: (o?: { signal?: AbortSignal }) => Promise<void>; onreading: ((e: NdefEvent) => void) | null; onreadingerror: (() => void) | null };

/** The text of the chip's first link or text record. */
function linkFrom(e: NdefEvent): string | null {
  for (const r of e.message.records) {
    if (!r.data) continue;
    if (r.recordType === "url" || r.recordType === "absolute-url") return new TextDecoder().decode(r.data);
    if (r.recordType === "text") return new TextDecoder(r.encoding || "utf-8").decode(r.data);
  }
  return null;
}

/**
 * "Tap my card" (2026-12-22, owner) on the existing card entry boxes. Android Chrome (Web NFC): tap the button, allow NFC,
 * hold the card to the back of the phone → the number and code fill in. iPhone / other browsers: no button — holding the
 * card to the phone opens its link, which brings them back to this page already filled in.
 */
export function TapCardButton({ onFill }: { onFill: (f: CardFill) => void }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [state, setState] = useState<"idle" | "scanning" | "done">("idle");
  const [err, setErr] = useState("");
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    setSupported(typeof window !== "undefined" && "NDEFReader" in window);
    return () => stop.current?.abort();
  }, []);

  async function scan() {
    setErr("");
    stop.current?.abort();
    const ac = new AbortController();
    stop.current = ac;
    const timer = setTimeout(() => { ac.abort(); setState("idle"); setErr("We didn't feel a card. Tap the button and hold the card flat to the back of your phone."); }, 60_000);
    try {
      const Reader = (window as unknown as { NDEFReader: new () => NdefReader }).NDEFReader;
      const reader = new Reader();
      reader.onreading = async (e) => {
        clearTimeout(timer);
        ac.abort();
        const link = linkFrom(e);
        if (!link) { setState("idle"); setErr("That chip is empty. Type the number and code printed on the card."); return; }
        const r = await readCardTap(link);
        if ("error" in r) { setState("idle"); setErr(r.error); return; }
        setState("done");
        onFill(r);
      };
      reader.onreadingerror = () => { setErr("We couldn't read that card. Hold it still against the back of your phone."); };
      await reader.scan({ signal: ac.signal });
      setState("scanning");
    } catch (e) {
      clearTimeout(timer);
      setState("idle");
      const name = (e as { name?: string })?.name;
      setErr(name === "NotAllowedError" ? "NFC permission was turned off. Allow NFC for usenearest.com in your browser settings, or type the number and code." : name === "NotReadableError" ? "NFC is off on this phone. Turn on NFC in your phone's settings, then try again." : "Tap reading isn't working on this phone. Type the number and code printed on the card.");
    }
  }

  if (supported === null) return null;
  if (!supported) return <span className="xs muted">iPhone: hold the top of your phone to the card — it opens this page with your card filled in. Or type the number and code below.</span>;
  return (
    <div className="col" style={{ gap: 6 }}>
      <button type="button" className="btn ghost" onClick={scan} disabled={state === "scanning"} style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center" }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17" /></svg>
        {state === "scanning" ? "Hold your card to the back of your phone…" : "Tap my card"}
      </button>
      {state === "done" && <span className="small" role="status" style={{ color: "#9FD8B8", fontWeight: 700 }}>✓ Card read — number and code filled in</span>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
