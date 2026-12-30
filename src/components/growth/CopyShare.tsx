"use client";
import { useState } from "react";

/** Copy, native Share (where the phone supports it) and Download QR for one partner link. */
export function CopyShare({ link, text, qrHref }: { link: string; text: string; qrHref?: string }) {
  const [msg, setMsg] = useState("");
  const copy = async () => { try { await navigator.clipboard.writeText(link); setMsg("Copied"); } catch { setMsg("Couldn't copy — press and hold the link"); } setTimeout(() => setMsg(""), 2500); };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ text, url: link }); } catch { /* closed */ } return; }
    copy();
  };
  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <button type="button" className="btn sm" style={{ width: "auto" }} onClick={copy}>Copy link</button>
      <button type="button" className="btn ghost sm" style={{ width: "auto" }} onClick={share}>Share</button>
      {qrHref && <a className="btn ghost sm" style={{ width: "auto" }} href={qrHref}>Download QR</a>}
      {msg && <span className="xs muted" role="status">{msg}</span>}
    </div>
  );
}
