"use client";
import Link from "next/link";
import { useClerk } from "@clerk/nextjs";
import { useState } from "react";

/** Shown when a booking link is opened while signed in to a different Nearest account (2026-12-13). */
export function WrongAccount({ email, path }: { email: string; path: string }) {
  const clerk = useClerk();
  const [busy, setBusy] = useState(false);
  return (
    <div className="scr">
      <div className="body" style={{ paddingTop: 40 }}>
        <div className="card" style={{ alignItems: "center", textAlign: "center", padding: 22, gap: 10 }}>
          <span className="disp h2">This appointment is on a different account</span>
          <span className="small muted">It was booked with <span className="b">{email}</span>, but this browser is signed in to another Nearest account.</span>
          <button className="btn" type="button" disabled={busy} style={{ width: "100%" }}
            onClick={async () => { setBusy(true); try { await clerk.signOut({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(path)}` }); } catch { window.location.href = `/sign-in?redirect_url=${encodeURIComponent(path)}`; } }}>
            {busy ? "Switching…" : "Sign in with that account"}
          </button>
          <Link className="link small" href="/bookings">Stay signed in and see my bookings</Link>
        </div>
      </div>
    </div>
  );
}
