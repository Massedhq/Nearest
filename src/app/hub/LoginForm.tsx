"use client";
import { useActionState } from "react";
import { signIn } from "./actions";

export function HubLogin() {
  const [state, run, pending] = useActionState(signIn, {});
  return (
    <form action={run} className="login" autoComplete="off">
      <div className="mark" style={{ fontSize: 40 }}>nearest.</div>
      <div><div className="b" style={{ fontSize: 20 }}>Nearest Hub</div><div className="muted sm">Counselors Outreach Corner · authorized Nearest staff only.</div></div>
      <label className="f" style={{ textAlign: "left" }}>Employee access number
        <input className="codein" type="password" name="code" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={14} required aria-label="Employee access number" />
      </label>
      {state.error && <p className="err" role="alert" style={{ margin: 0 }}>{state.error}</p>}
      <button className="btn big" type="submit" disabled={pending}>{pending ? "Checking…" : "Open the Hub"}</button>
      <p className="muted xs" style={{ margin: 0 }}>Access numbers are issued by Nearest administration.</p>
    </form>
  );
}
