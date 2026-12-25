"use client";
import { useActionState, useEffect, useState } from "react";
import { signUpForClass, type RegisterState } from "@/app/class-series-actions";
import type { ReactNode } from "react";

/** Time left to sign up, e.g. "23h 41m". */
export function Countdown({ until }: { until: string }) {
  const end = new Date(until).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const ms = Math.max(0, end - now);
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60_000);
  return <span style={{ font: "800 30px var(--font-body, Manrope)", color: "#D9BD79", letterSpacing: ".02em" }}>{ms <= 0 ? "Time's up" : `${h}h ${String(m).padStart(2, "0")}m`}</span>;
}

/** The official sign-up after the "You can now sign up" email — plus the optional bag for professionals. */
export function ClassSignUp({ holdId, bag, waiver, guardianEmail, preview }: { holdId: string; bag: { items: { name: string; qty: number }[]; price: string } | null; waiver?: ReactNode; guardianEmail?: string | null; preview?: boolean }) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(signUpForClass, {});
  const [withBag, setWithBag] = useState(false);
  return (
    <form action={action} className="col" style={{ gap: 12 }}>
      <input type="hidden" name="holdId" value={holdId} />
      {bag && (
        <div className="card warn" style={{ gap: 6 }}>
          <span className="eyebrow">Optional</span><span className="b">Add the class bag</span>
          <span className="xs muted">Keep the tools to recreate the look. Not needed to attend — the class itself is free.</span>
          {bag.items.map((i) => <span key={i.name} className="row between small"><span>{i.name}</span><span className="muted">× {i.qty}</span></span>)}
          <label className="check"><input type="checkbox" name="bag" checked={withBag} onChange={(e) => setWithBag(e.target.checked)} /> <span>Add the bag · <b>{bag.price}</b></span></label>
        </div>
      )}
      {waiver}
      {guardianEmail && <div className="card warn small" style={{ gap: 4 }}><span className="b">Your parent or guardian signs the waiver</span><span className="muted">When you tap Sign up, we&apos;ll email {guardianEmail} the class waiver. You&apos;re officially signed up once they sign it.</span></div>}
      <label className="check"><input type="checkbox" name="consent" required /> <span>I agree to the class rules.</span></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn" style={{ background: "#D9BD79", color: "#0A0A0A" }} disabled={pending || preview}>{pending ? "Saving…" : withBag ? "Sign up & pay for the bag" : waiver ? "Sign the waiver & sign up" : "Sign up for the class"}</button>
    </form>
  );
}
