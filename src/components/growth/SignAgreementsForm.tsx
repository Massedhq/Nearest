"use client";
import { useActionState, useCallback, useState } from "react";
import { SignaturePad } from "@/components/classroom/SignaturePad";
import { signAgreements } from "@/app/growth/actions";

type D = { id: string; title: string; version: string; body: string };

/** Every agreement in its own scroll box; signing unlocks once each one has been read to the end. One signature signs them all. */
export function SignAgreementsForm({ docs, legalName }: { docs: D[]; legalName: string }) {
  const [state, action, busy] = useActionState(signAgreements, {});
  const [read, setRead] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState(docs[0]?.id ?? "");
  const [signed, setSigned] = useState(false);
  const onScroll = useCallback((id: string, el: HTMLDivElement) => {
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setRead((r) => (r[id] ? r : { ...r, [id]: true }));
  }, []);
  const all = docs.every((d) => read[d.id]);
  const next = (id: string) => { const i = docs.findIndex((d) => d.id === id); const n = docs[i + 1]; if (n) setOpen(n.id); };
  return (
    <form action={action} className="col" style={{ gap: 14 }}>
      <input type="hidden" name="docs" value={docs.map((d) => d.id).join(",")} />
      <div className="row between"><b className="small">{docs.filter((d) => read[d.id]).length} of {docs.length} read</b><span className="xs muted">Open each one and scroll to the end</span></div>
      <div className="gbar"><i style={{ width: `${(docs.filter((d) => read[d.id]).length / Math.max(1, docs.length)) * 100}%` }} /></div>
      {docs.map((d) => (
        <div key={d.id} className="card" style={{ gap: 8, padding: 12 }}>
          <button type="button" className="row between" style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", cursor: "pointer", textAlign: "left" }} onClick={() => setOpen(open === d.id ? "" : d.id)} aria-expanded={open === d.id}>
            <span className="small"><b>{d.title}</b> <span className="xs muted">· v{d.version}</span></span>
            <span className={read[d.id] ? "tag ok" : "tag"}>{read[d.id] ? "Read" : "Open"}</span>
          </button>
          {open === d.id && (
            <>
              <div className="doc" tabIndex={0} onScroll={(e) => onScroll(d.id, e.currentTarget)} ref={(el) => { if (el && el.scrollHeight <= el.clientHeight + 8) setTimeout(() => setRead((r) => (r[d.id] ? r : { ...r, [d.id]: true })), 0); }}>{d.body}</div>
              {read[d.id] && <button type="button" className="link small" style={{ alignSelf: "flex-end" }} onClick={() => next(d.id)}>Next agreement</button>}
            </>
          )}
        </div>
      ))}
      <label className="check"><input type="checkbox" name="esign" required /><span className="small">I agree to sign electronically and that my electronic signature is legally binding.</span></label>
      <label className="check"><input type="checkbox" name="agree" required /><span className="small">I have read and agree to every agreement above.</span></label>
      <div className="field"><label htmlFor="printedName">Printed legal name</label><input id="printedName" name="printedName" placeholder={legalName} required autoComplete="name" /></div>
      <div className="field"><label>Sign here</label><SignaturePad light onChange={setSigned} /></div>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.ok && <p className="okmsg" role="status">{state.ok}</p>}
      <button className="btn" type="submit" disabled={busy || !all || !signed}>{busy ? "Signing…" : !all ? "Read every agreement to sign" : "Sign and turn on my links"}</button>
    </form>
  );
}
