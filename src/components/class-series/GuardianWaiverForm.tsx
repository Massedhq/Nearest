"use client";
import { useActionState, type ReactNode } from "react";
import { signWaiverAsGuardian, type RegisterState } from "@/app/class-series-actions";

/** The parent / legal guardian's details + the waiver, signed in one step. */
export function GuardianWaiverForm({ token, children }: { token: string; children: ReactNode }) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(signWaiverAsGuardian, {});
  if (state.ok) return <div className="card ok" style={{ gap: 6 }}><span className="b">Thank you.</span><span className="small">{state.ok}</span></div>;
  return (
    <form action={action} className="col" style={{ gap: 12 }}>
      <input type="hidden" name="token" value={token} />
      <div className="card" style={{ gap: 8 }}>
        <span className="b">Parent or legal guardian</span>
        <label className="field"><span>Your full name</span><input name="g_name" required maxLength={120} autoComplete="name" /></label>
        <label className="field"><span>Relationship to the student</span><input name="g_relationship" required maxLength={60} placeholder="Mother, father, legal guardian…" /></label>
        <label className="field"><span>Phone</span><input name="g_phone" required inputMode="tel" autoComplete="tel" maxLength={30} /></label>
        <label className="field"><span>Email</span><input name="g_email" type="email" required autoComplete="email" maxLength={160} /></label>
      </div>
      {children}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Signing…" : "Sign the waiver"}</button>
    </form>
  );
}
