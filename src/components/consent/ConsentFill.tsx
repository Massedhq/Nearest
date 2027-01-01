"use client";
import { useActionState, useState } from "react";
import { SignaturePad } from "@/components/classroom/SignaturePad";
import type { FormState } from "@/components/ActionForm";

type Q = { id: string; q: string; detail?: string };
type Prev = { id: string; yes: boolean | null; detail: string }[] | null;

/** Yes/No questions (a "tell us more" box opens on Yes), two agreements, typed legal name and a drawn signature. */
export function ConsentFill({ action, hidden, questions, prev, agreements, guardian, who }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; hidden: Record<string, string>; questions: Q[]; prev: Prev; agreements: string[]; guardian?: boolean; who?: string;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  const [ans, setAns] = useState<Record<string, "yes" | "no" | "">>(() => Object.fromEntries(questions.map((q) => {
    const p = prev?.find((x) => x.id === q.id);
    return [q.id, p ? (p.yes ? "yes" : "no") : ""];
  })));
  if (state.ok) return <div className="card"><b>{state.ok}</b></div>;
  return (
    <form action={run} className="col" style={{ gap: 14 }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {prev && <div className="card small">We filled in {guardian ? "the" : "your"} answers from last time. Check each one — change anything that&apos;s different now.</div>}
      <div className="card" style={{ gap: 0 }}>
        {questions.map((q) => (
          <div key={q.id} className="cq">
            <span className="small b">{q.q}</span>
            <div className="cq-yn">
              {(["yes", "no"] as const).map((v) => (
                <label key={v} className={ans[q.id] === v ? "on" : ""}>
                  <input type="radio" name={`q_${q.id}`} value={v} checked={ans[q.id] === v} onChange={() => setAns({ ...ans, [q.id]: v })} required />
                  {v === "yes" ? "Yes" : "No"}
                </label>
              ))}
            </div>
            {ans[q.id] === "yes" && q.detail && <input className="field" name={`d_${q.id}`} placeholder={q.detail} maxLength={500} defaultValue={prev?.find((x) => x.id === q.id)?.detail ?? ""} required />}
          </div>
        ))}
      </div>
      <div className="card" style={{ gap: 12 }}>
        {agreements.map((a, i) => (
          <label key={i} className="check"><input type="checkbox" name={`agree${i + 1}`} required /><span className="small">{a}</span></label>
        ))}
        {guardian && <input className="field" name="relationship" placeholder="Your relationship to the student (mother, father, legal guardian…)" maxLength={60} required />}
        <input className="field" name="printed" placeholder="Your full legal name" maxLength={120} required autoComplete="name" />
        <span className="xs muted">Sign below{who ? ` — ${who}` : ""}</span>
        <SignaturePad />
      </div>
      {state.error && <p className="err">{state.error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Sign the form"}</button>
    </form>
  );
}
