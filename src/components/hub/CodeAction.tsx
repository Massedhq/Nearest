"use client";
import { useActionState } from "react";
import { CopyText } from "@/components/CopyText";

type S = { error?: string; ok?: string };

/** A form whose answer is a sign-in message (access number) to copy or send to the employee. */
export function CodeAction({ action, label, children, buttonClass = "btn ghost sm" }: { action: (p: S, f: FormData) => Promise<S>; label: string; children?: React.ReactNode; buttonClass?: string }) {
  const [state, run, pending] = useActionState<S, FormData>(action, {});
  const msg = state.ok ?? "";
  const send = msg.split("\n\n").pop() ?? msg;
  return (
    <form action={run} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {children}
      <div><button className={buttonClass} type="submit" disabled={pending}>{pending ? "One moment…" : label}</button></div>
      {state.error && <p className="err" role="alert" style={{ margin: 0 }}>{state.error}</p>}
      {msg && (
        <div style={{ border: "1px solid #9FB5A6", background: "#EEF4F0", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="sm" style={{ whiteSpace: "pre-wrap" }}>{msg}</div>
          <div className="row">
            <CopyText text={send} label="Copy message" />
            <button type="button" className="btn ghost sm" onClick={() => { if (navigator.share) navigator.share({ text: send }).catch(() => {}); }}>Send it</button>
          </div>
        </div>
      )}
    </form>
  );
}
