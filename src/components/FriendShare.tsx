"use client";
import { useEffect, useState } from "react";

const shareText = (url: string, kind: "scratch" | "voucher") => kind === "scratch"
  ? `I just voted for the beauty services I want in our city and scratched a Nearest GRANTED card for a reward. Vote and scratch for yours here: ${url}`
  : `I just voted for the beauty services I want in our city and got a Nearest GRANTED voucher. Vote and get yours here: ${url}`;

/** Share with a friend — copy the message (with the link) or open the phone's share sheet. */
export function FriendShare({ share }: { share: { url: string; left: number; limit: number; kind: "scratch" | "voucher" } }) {
  const [copied, setCopied] = useState(false);
  const [canSend, setCanSend] = useState(false);
  useEffect(() => { setCanSend(typeof navigator !== "undefined" && "share" in navigator); }, []);
  const text = shareText(share.url, share.kind);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { window.prompt("Copy this and send it to your friend:", text); }
  };
  const send = async () => {
    try { await navigator.share({ title: "Nearest GRANTED", text }); } catch { /* closed — nothing to do */ }
  };
  return (
    <div className="card" style={{ gap: 8 }}>
      <span className="b">Share with a friend</span>
      {share.left > 0 ? (
        <>
          <span className="small">Send this to your friends so they can vote and get their own reward — no card or voucher needed. You can share with {share.left} more {share.left === 1 ? "friend" : "friends"}.</span>
          <div className="field"><label htmlFor="share-text">Your message</label>
            <textarea id="share-text" readOnly rows={4} value={text} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <button className="btn" type="button" onClick={copy}>{copied ? "Copied — now paste it to your friend" : "Copy message"}</button>
          {canSend && <button className="btn ghost" type="button" onClick={send}>Send it</button>}
        </>
      ) : (
        <span className="small">You&apos;ve shared with {share.limit} friends — that&apos;s the most for one card. Thank you!</span>
      )}
    </div>
  );
}
