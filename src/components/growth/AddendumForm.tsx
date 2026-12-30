"use client";
import { useActionState, useState } from "react";
import { SignaturePad } from "@/components/classroom/SignaturePad";
import { signAddendum } from "@/app/growth/actions";

export function AddendumForm({ title, body, legalName }: { title: string; body: string; legalName: string }) {
  const [state, action, busy] = useActionState(signAddendum, {});
  const [signed, setSigned] = useState(false);
  return (
    <form action={action} className="col" style={{ gap: 12 }}>
      <b>{title}</b>
      <div className="doc">{body}</div>
      <label className="check"><input type="checkbox" name="agree" required /><span className="small">I agree to this updated agreement and sign it electronically.</span></label>
      <div className="field"><label htmlFor="addName">Printed legal name</label><input id="addName" name="printedName" placeholder={legalName} required /></div>
      <SignaturePad light onChange={setSigned} />
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.ok && <p className="okmsg">{state.ok}</p>}
      <button className="btn" disabled={busy || !signed}>{busy ? "Signing…" : "Sign and accept my promotion"}</button>
    </form>
  );
}
