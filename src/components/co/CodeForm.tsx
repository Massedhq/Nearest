"use client";
import { useActionState } from "react";
import { CopyText } from "@/components/CopyText";

type R = { error?: string; ok?: string; code?: string };
/** A form whose action returns a new access number — shown here ONCE, never stored or shown again. */
export function CodeForm({ action, children, submitLabel, className = "col g16" }: { action: (p: R, f: FormData) => Promise<R>; children: React.ReactNode; submitLabel: string; className?: string }) {
  const [state, run, pending] = useActionState<R, FormData>(action, {});
  return (
    <form action={run} className={className}>
      {children}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.ok && <p className="okmsg" role="status">{state.ok}</p>}
      {state.code && (
        <div className="card col g8" style={{ border: "1px solid #2E5A43" }}>
          <span className="xs muted">Access number — shown only now. Give it to the employee privately; Nearest stores only a scrambled copy.</span>
          <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: ".2em" }}>{state.code.replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3")}</span>
          <div className="row"><CopyText text={state.code} label="Copy number" /><span className="xs muted">They sign in at usenearest.com/campaign-outreach</span></div>
        </div>
      )}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Working…" : submitLabel}</button>
    </form>
  );
}
