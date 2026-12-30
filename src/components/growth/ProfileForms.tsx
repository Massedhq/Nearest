"use client";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { saveProfile, setPhotoConsent, leaveProgram } from "@/app/growth/actions";
import { shrinkPhoto } from "./GrowthDetailsForm";

type P = { display: string; socials: Record<string, string>; website: string; nReferrals: boolean; nStatements: boolean };

export function ProfileForm({ p }: { p: P }) {
  const [state, action, busy] = useActionState(saveProfile, {});
  return (
    <form action={action} className="col" style={{ gap: 12 }}>
      <div className="field"><label htmlFor="display">Display name</label><input id="display" name="display" defaultValue={p.display} required maxLength={40} /></div>
      <div className="grid2">
        {["instagram", "tiktok", "facebook", "youtube"].map((k) => (
          <div key={k} className="field"><label htmlFor={k} style={{ textTransform: "capitalize" }}>{k === "tiktok" ? "TikTok" : k === "youtube" ? "YouTube" : k}</label><input id={k} name={k} defaultValue={p.socials[k] ?? ""} /></div>
        ))}
      </div>
      <div className="field"><label htmlFor="website">Website or other link</label><input id="website" name="website" type="url" defaultValue={p.website} placeholder="https://" /></div>
      <b className="small">Emails</b>
      <label className="check"><input type="checkbox" name="n_referrals" defaultChecked={p.nReferrals} /><span className="small">Email me when someone signs up with my link</span></label>
      <label className="check"><input type="checkbox" name="n_statements" defaultChecked={p.nStatements} /><span className="small">Email my monthly earnings statement</span></label>
      <span className="xs muted">Payouts, agreements and account notices are always emailed. Nearest never emails you for every single booking.</span>
      {state.error && <p className="err">{state.error}</p>}
      {state.ok && <p className="okmsg">{state.ok}</p>}
      <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function PhotoChange() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  async function pick(f: File | undefined) {
    if (!f) return;
    setMsg("Uploading…");
    try {
      const fd = new FormData(); fd.set("mode", "photo"); fd.set("photo", await shrinkPhoto(f), "photo.jpg");
      const r = await fetch("/api/growth/profile", { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      setMsg(r.ok && !j.error ? "Saved." : j.error ?? "Couldn't save the photo.");
      router.refresh();
    } catch { setMsg("Couldn't save the photo."); }
  }
  return (
    <span className="row" style={{ gap: 8, alignItems: "center" }}>
      <label className="btn ghost sm" style={{ width: "auto", cursor: "pointer" }}>Change photo<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} /></label>
      {msg && <span className="xs muted">{msg}</span>}
    </span>
  );
}

export function PhotoConsentForm({ on, body, legalName }: { on: boolean; body: string; legalName: string }) {
  const [state, action, busy] = useActionState(setPhotoConsent, {});
  return (
    <form action={action} className="col" style={{ gap: 10 }}>
      <details><summary className="small" style={{ cursor: "pointer" }}>Read the consent</summary><div className="doc" style={{ marginTop: 8 }}>{body}</div></details>
      {on ? (
        <><span className="small">You agreed. Nearest may use your photo and display name in partner promotions.</span><input type="hidden" name="yes" value="0" /><button className="btn ghost sm" style={{ width: "auto" }} disabled={busy}>Withdraw my consent</button></>
      ) : (
        <>
          <input type="hidden" name="yes" value="1" />
          <div className="field"><label htmlFor="pcName">Type your legal name to agree (optional)</label><input id="pcName" name="printedName" placeholder={legalName} required /></div>
          <button className="btn ghost sm" style={{ width: "auto" }} disabled={busy}>I agree</button>
        </>
      )}
      {state.error && <p className="err">{state.error}</p>}
      {state.ok && <p className="okmsg">{state.ok}</p>}
    </form>
  );
}

export function LeaveForm() {
  const [state, action, busy] = useActionState(leaveProgram, {});
  return (
    <form action={action} className="col" style={{ gap: 10 }}>
      <label className="check"><input type="checkbox" name="sure" /><span className="small">I want to end my Growth Partner partnership. My links will stop working.</span></label>
      {state.error && <p className="err">{state.error}</p>}
      {state.ok && <p className="okmsg">{state.ok}</p>}
      <button className="btn ghost sm" style={{ width: "auto" }} disabled={busy}>End my partnership</button>
    </form>
  );
}
