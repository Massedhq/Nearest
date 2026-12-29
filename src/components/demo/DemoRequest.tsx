"use client";
import { useActionState, useState } from "react";
import { requestDemoService } from "@/app/demo-actions";

/** "Request This Service" on a sample profile — one service at a time. Signed-in visitors only add a note. */
export function DemoRequest({ demoId, services, signedIn, prices }: { demoId: string; services: { name: string; price: string | null; minutes: number }[]; signedIn: boolean; prices: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [state, action, pending] = useActionState(requestDemoService, {});
  const [sent, setSent] = useState<string[]>([]);
  if (state.ok && open && !sent.includes(open)) { setSent([...sent, open]); setOpen(null); }
  return (
    <div className="card" style={{ gap: 0 }}>
      <span className="eyebrow" style={{ paddingBottom: 6 }}>Services</span>
      {services.map((s, i) => (
        <div key={s.name} style={{ borderTop: i ? "1px solid #1C1C1F" : "none", padding: "12px 0" }}>
          <div className="row between" style={{ gap: 10, alignItems: "center" }}>
            <span className="grow"><b className="small">{s.name}</b><span className="xs muted" style={{ display: "block" }}>{s.minutes} min</span></span>
            {prices && s.price && <span className="b">{s.price}</span>}
            {sent.includes(s.name)
              ? <span className="tag">Requested</span>
              : <button type="button" className={open === s.name ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }} onClick={() => setOpen(open === s.name ? null : s.name)}>{open === s.name ? "Close" : "Request This Service"}</button>}
          </div>
          {open === s.name && (
            <form action={action} className="col" style={{ gap: 10, marginTop: 10 }}>
              <input type="hidden" name="demoId" value={demoId} />
              <input type="hidden" name="service" value={s.name} />
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1 }} />
              {!signedIn && (
                <>
                  <label className="field"><span>Your name</span><input name="name" autoComplete="name" required /></label>
                  <label className="field"><span>Email</span><input name="email" type="email" autoComplete="email" required /></label>
                  <label className="check"><input type="checkbox" name="consent" /> <span>Email me when a professional near me offers this service.</span></label>
                </>
              )}
              <label className="field"><span>Anything we should know? (optional)</span><input name="note" maxLength={500} placeholder="Best days, the look you want…" /></label>
              {state.error && <p className="err" role="alert" style={{ margin: 0 }}>{state.error}</p>}
              <button className="btn" disabled={pending}>{pending ? "Sending…" : `Request ${s.name}`}</button>
            </form>
          )}
        </div>
      ))}
      {sent.length > 0 && <p className="small" style={{ margin: "8px 0 0", color: "#9FD8B8" }}>Thanks — we&apos;ll let you know when a professional near you offers {sent.length === 1 ? "it" : "these"}.</p>}
    </div>
  );
}
