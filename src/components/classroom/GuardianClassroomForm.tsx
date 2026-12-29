"use client";
import { useActionState, useCallback, useState } from "react";
import { guardianSignClassroom } from "@/app/classroom-actions";
import { TermsWindow } from "./TermsWindow";
import { SignaturePad } from "./SignaturePad";

type Terms = { version: string; sections: { title: string; body: string }[] };

/** The parent/guardian's signature for a minor's Nearest Classroom model enrollment. */
export function GuardianClassroomForm({ token, first, terms, riskTitle, acks, mediaText, mediaNote, email }: { token: string; first: string; terms: Terms; riskTitle: string; acks: string[]; mediaText: string; mediaNote: string; email: string }) {
  const [state, action, pending] = useActionState(guardianSignClassroom, {});
  const [read, setRead] = useState(false);
  const [signed, setSigned] = useState(false);
  const onRead = useCallback(() => setRead(true), []);
  if (state.ok) return <div className="card ok" style={{ gap: 6 }}><b>Thank you — you signed.</b><span className="small">{first}&apos;s enrollment is complete. We&apos;ll let them know when a workshop opens near them.</span></div>;
  return (
    <form action={action} className="col g16">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="termsVersion" value={terms.version} />
      <TermsWindow terms={terms} riskTitle={riskTitle} onRead={onRead} />
      {!read && <span className="xs muted center">The signature section unlocks when you reach the end of the document.</span>}
      <fieldset disabled={!read} className="col g16" style={{ border: 0, padding: 0, margin: 0, opacity: read ? 1 : 0.45 }}>
        <div className="card">
          <span className="eyebrow">About you</span>
          <label className="field"><span>Your full legal name</span><input name="name" autoComplete="name" required /></label>
          <label className="field"><span>Relationship to {first}</span><select name="relationship" defaultValue="" required><option value="" disabled>Choose…</option><option>Parent</option><option>Legal guardian</option></select></label>
          <label className="field"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" required /></label>
          <label className="field"><span>Email</span><input name="email" type="email" defaultValue={email} autoComplete="email" required /></label>
        </div>
        <div className="card">
          <span className="eyebrow">Tick each one</span>
          {acks.map((a, i) => <label key={i} className="check"><input type="checkbox" name={`ack${i + 1}`} /> <span>{a}</span></label>)}
        </div>
        <div className="card">
          <span className="eyebrow">Separate · Photo &amp; video consent</span>
          <span className="small muted">{mediaNote}</span>
          <label className="check"><input type="checkbox" name="media" /> <span>{mediaText}</span></label>
        </div>
        <div className="card">
          <label className="field"><span>Printed full legal name</span><input name="printedName" /></label>
          <span className="lbl">Electronic signature</span>
          <SignaturePad onChange={setSigned} />
        </div>
        {state.error && <p className="err" role="alert" style={{ margin: 0 }}>{state.error}</p>}
        <button className={signed && !pending ? "btn" : "btn dis"} disabled={!signed || pending}>{pending ? "Saving…" : `Agree, sign for ${first}`}</button>
      </fieldset>
    </form>
  );
}
