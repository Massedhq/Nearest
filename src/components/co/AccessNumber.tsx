"use client";
import { useState } from "react";

/**
 * See an employee's access number again, copy it, and send it back out (owner, 2026-12-21).
 * Nothing is on the page until "Show" is tapped; every look is logged on the server.
 */
export function AccessNumber({ id, first, reveal }: { id: string; first: string; reveal: (id: string) => Promise<{ code?: string; no?: string; error?: string }> }) {
  const [got, setGot] = useState<{ code?: string; no?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const msg = got?.code ? `Hi ${first}, here is your Nearest Campaign Outreach sign-in.\nGo to usenearest.com/campaign-outreach and enter your 10-digit access number: ${got.code}\nYour employee ID is ${got.no}. Please keep this number private.` : "";
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2000); } catch { setCopied("Couldn't copy — press and hold to copy"); } };
  const send = async () => { try { if (navigator.share) { await navigator.share({ text: msg }); return; } } catch { return; } copy(msg, "Message copied"); };
  if (!got) return <button type="button" className="link xs" disabled={busy} onClick={async () => { setBusy(true); setGot(await reveal(id)); setBusy(false); }}>{busy ? "…" : "Show access number"}</button>;
  if (got.error) return <span className="xs" style={{ color: "#F2A38F" }}>{got.error}</span>;
  return (
    <span className="col" style={{ gap: 4 }}>
      <span className="b" style={{ letterSpacing: ".08em", fontVariantNumeric: "tabular-nums" }}>{got.code}</span>
      <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="link xs" onClick={() => copy(got.code!, "Number copied")}>Copy number</button>
        <button type="button" className="link xs" onClick={() => copy(msg, "Message copied")}>Copy message</button>
        <button type="button" className="link xs" onClick={send}>Send it</button>
        <button type="button" className="link xs" onClick={() => setGot(null)}>Hide</button>
      </span>
      {copied && <span className="xs" style={{ color: "#9FD8B8" }}>{copied}</span>}
    </span>
  );
}
