"use client";
import { useActionState, useCallback, useState } from "react";
import { submitEnrollment } from "@/app/classroom-actions";
import { TermsWindow } from "./TermsWindow";
import { SignaturePad } from "./SignaturePad";

type Terms = { version: string; sections: { title: string; body: string }[] };
type Prefill = { name: string; email: string; city: string; zip: string; school: string; student: "" | "verified" | "pending" | "not"; business: string; category: string; prefs: Record<string, string | string[]>; allergies: string };
type Choices = { styles: string[]; lengths: string[]; experience: string[]; days: string[]; travel: string[]; shirts: readonly string[] };

const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
const one = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Nearest Classroom enrollment, steps 2–3 (step 1 = their Nearest account): details (filled in from the account,
 * no class date), then the Terms window (scroll to the end), then the agreement — two boxes, printed name,
 * drawn signature and the separate photo & video consent. Under 18: the parent/guardian signs next.
 */
export function ClassroomEnroll({ kind, prefill, terms, riskTitle, acks, mediaText, mediaNote, choices, minor, resign, editHref }: {
  kind: "pro" | "model"; prefill: Prefill; terms: Terms; riskTitle: string; acks: string[]; mediaText: string; mediaNote: string; choices: Choices; minor: boolean; resign: boolean; editHref: string;
}) {
  const [state, action, pending] = useActionState(submitEnrollment, {});
  const [step, setStep] = useState<"details" | "terms" | "sign">(resign ? "terms" : "details");
  const [read, setRead] = useState(false);
  const [styles, setStyles] = useState<string[]>(arr(prefill.prefs.styles));
  const [days, setDays] = useState<string[]>(arr(prefill.prefs.days));
  const [length, setLength] = useState(one(prefill.prefs.length));
  const [exp, setExp] = useState(one(prefill.prefs.experience));
  const [checks, setChecks] = useState(() => acks.map(() => false));
  const [media, setMedia] = useState(false);
  const [signed, setSigned] = useState(false);
  const [name, setName] = useState("");
  const onRead = useCallback(() => setRead(true), []);
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const canSign = checks.every(Boolean) && media && signed && name.trim().split(/\s+/).length >= 2;
  const today = new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" });
  const chip = (on: boolean) => `chip${on ? " on" : ""}`;
  const isPro = kind === "pro";

  return (
    <form action={action} className="col g16">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="termsVersion" value={terms.version} />
      {styles.map((s) => <input key={s} type="hidden" name="styles" value={s} />)}
      {days.map((d) => <input key={d} type="hidden" name="days" value={d} />)}
      <input type="hidden" name="length" value={length} />
      <input type="hidden" name="experience" value={exp} />

      {/* Step 2 — details */}
      <div className="col g16" style={{ display: step === "details" ? "flex" : "none" }}>
        <div className="col g4">
          <span className="eyebrow">Step 2 of 3 · Your details</span>
          <h1 className="disp h2">Check your enrollment details</h1>
          <span className="small muted">No class date needed today. You&apos;ll pick a date when a workshop opens.</span>
        </div>
        <div className="card" style={{ gap: 0 }}>
          <div className="row between" style={{ paddingBottom: 8 }}><span className="eyebrow">From your Nearest account</span><a className="link xs" href={editHref}>Edit</a></div>
          <Row k="Name" v={prefill.name} />
          {isPro && prefill.business && <Row k="Business" v={prefill.business} />}
          <Row k="Email" v={prefill.email} />
          {prefill.city && <Row k={isPro ? "City" : prefill.school ? "School city" : "City"} v={prefill.city} />}
          {prefill.school && <Row k="School" v={prefill.school} />}
          {isPro && prefill.category && <Row k="Main service" v={prefill.category} />}
          {!isPro && <Row k="Student status" v={prefill.student === "verified" ? "Verified student · priority" : prefill.student === "pending" ? "Student · verification in progress" : "Not a student · 18+"} last />}
        </div>
        <div className="card">
          <span className="eyebrow">{isPro ? "Training preferences" : "Model preferences"}</span>
          <label className="field"><span>ZIP code</span><input name="zip" inputMode="numeric" maxLength={5} defaultValue={prefill.zip} placeholder="5-digit ZIP" required /></label>
          <span className="lbl">{isPro ? "What you'd like to learn" : "Styles you'd like to model for"}</span>
          <div className="chips">{choices.styles.map((s) => <button key={s} type="button" className={chip(styles.includes(s))} aria-pressed={styles.includes(s)} onClick={() => toggle(styles, setStyles, s)}>{s}</button>)}</div>
          {isPro ? (
            <><span className="lbl">Your experience</span>
              <div className="chips">{choices.experience.map((s) => <button key={s} type="button" className={chip(exp === s)} aria-pressed={exp === s} onClick={() => setExp(s)}>{s}</button>)}</div></>
          ) : (
            <><span className="lbl">Your hair length today</span>
              <div className="chips">{choices.lengths.map((s) => <button key={s} type="button" className={chip(length === s)} aria-pressed={length === s} onClick={() => setLength(s)}>{s}</button>)}</div></>
          )}
          <span className="lbl">When you can usually come</span>
          <div className="chips">{choices.days.map((s) => <button key={s} type="button" className={chip(days.includes(s))} aria-pressed={days.includes(s)} onClick={() => toggle(days, setDays, s)}>{s}</button>)}</div>
          <label className="field"><span>How far will you travel?</span>
            <select name="travel" defaultValue={one(prefill.prefs.travel) || ""} required><option value="" disabled>Choose…</option>{choices.travel.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="field"><span>T-shirt size</span>
            <select name="shirt" defaultValue={one(prefill.prefs.shirt) || ""} required><option value="" disabled>Choose your size…</option>{choices.shirts.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        {!isPro && (
          <div className="card">
            <span className="eyebrow">Health &amp; safety</span>
            <label className="field"><span>Known allergies, sensitivities or scalp conditions</span><textarea name="allergies" defaultValue={prefill.allergies} placeholder={'Write "None" if you have none'} /></label>
            <span className="xs muted">Required. The professional sees this before your service.</span>
          </div>
        )}
        {minor && <div className="card warn small"><span><b style={{ color: "#E3C58A" }}>Under 18?</b> After you sign, we email your parent or legal guardian to sign too. Your enrollment stays pending until they do.</span></div>}
        <button type="button" className="btn" onClick={() => { setStep("terms"); window.scrollTo(0, 0); }}>Continue to Terms &amp; Conditions</button>
      </div>

      {/* Step 3a — Terms window */}
      <div className="col g16" style={{ display: step === "terms" ? "flex" : "none" }}>
        <div className="col g4">
          <span className="eyebrow">Step 3 of 3 · Terms &amp; Conditions</span>
          <h1 className="disp h2">{resign ? "The Terms have been updated" : "Read the Terms & Conditions"}</h1>
          {resign && <span className="small muted">Read the new version and sign again to keep registering for workshops.</span>}
        </div>
        <TermsWindow terms={terms} riskTitle={riskTitle} onRead={onRead} />
        {!read && <span className="xs muted center">Signing unlocks when you reach the end of the document.</span>}
        <button type="button" className={read ? "btn" : "btn dis"} disabled={!read} onClick={() => { setStep("sign"); window.scrollTo(0, 0); }}>I&apos;ve read it — continue to sign</button>
        {!resign && <button type="button" className="link small center" onClick={() => setStep("details")}>Back to my details</button>}
      </div>

      {/* Step 3b — agreement */}
      <div className="col g16" style={{ display: step === "sign" ? "flex" : "none" }}>
        <div className="card ok small"><span>You reached the end of the Terms &amp; Conditions. <button type="button" className="link small" onClick={() => setStep("terms")}>Read again</button></span></div>
        <div className="col g4"><span className="eyebrow">Agreement</span><h1 className="disp h2">Agreement confirmation</h1></div>
        <div className="card">
          <span className="eyebrow">Tick each one</span>
          {acks.map((a, i) => (
            <label key={i} className="check"><input type="checkbox" name={`ack${i + 1}`} checked={checks[i]} onChange={(e) => setChecks((c) => c.map((x, j) => (j === i ? e.target.checked : x)))} /> <span>{a}</span></label>
          ))}
        </div>
        <div className="card">
          <label className="field"><span>Printed full legal name</span><input name="printedName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your full legal name" autoComplete="name" /></label>
          <span className="lbl">Electronic signature</span>
          <SignaturePad onChange={setSigned} />
          <div className="row between xs muted" style={{ borderTop: "1px solid #1C1C1F", paddingTop: 8 }}><span>Date: {today} (automatic)</span><span>Terms v{terms.version}</span></div>
          <span className="xs muted">We record the date, time, your account ID and the agreement version.</span>
        </div>
        <div className="card">
          <span className="eyebrow">Separate · Photo &amp; video consent</span>
          <span className="small muted">{mediaNote}</span>
          <label className="check"><input type="checkbox" name="media" checked={media} onChange={(e) => setMedia(e.target.checked)} /> <span>{mediaText}</span></label>
        </div>
        {state.error && <p className="err" role="alert" style={{ margin: 0 }}>{state.error}</p>}
        <button className={canSign && !pending ? "btn" : "btn dis"} disabled={!canSign || pending} type="submit">{pending ? "Saving…" : "Agree, Sign & Complete Enrollment"}</button>
        {!canSign && <span className="xs muted center">The button turns on once every box is ticked, your name is typed and you&apos;ve signed.</span>}
      </div>
    </form>
  );
}

function Row({ k, v, last }: { k: string; v: string; last?: boolean }) {
  return <div className="row between small" style={{ padding: "9px 0", borderBottom: last ? 0 : "1px solid #1C1C1F" }}><span className="muted">{k}</span><b style={{ textAlign: "right" }}>{v || "—"}</b></div>;
}
