"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { submitReport } from "./actions";
import { chicagoToUtc } from "@/lib/time";
import { OUTCOMES, POSITIONS, VERIFY, PLACEMENT, PROMO_ANSWER, CONTACT_METHODS, PLACE_SPOTS, NO_CONTACT, fullAddress } from "@/lib/co/constants";
import type { SaveResult } from "@/lib/co/work";

export type BizForForm = {
  id: string; businessId: string; name: string; street: string | null; suite: string | null; city: string | null; state: string | null; zip: string | null;
  county: string | null; phone: string | null; ownerName: string | null; contactPerson: string | null; email: string | null; website: string | null;
  instagram: string | null; facebook: string | null; storeHours: string | null; verifyStatus: string;
};

const key = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const Opt = ({ name, value, label, checked, onChange }: { name: string; value: string; label: string; checked: boolean; onChange: (v: string) => void }) => (
  <label className="opt"><input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} /> <span>{label}</span></label>
);
const In = ({ label, name, defaultValue, type = "text", ...rest }: { label: string; name: string; defaultValue?: string | null; type?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) => (
  <label className="f">{label}<input type={type} name={name} defaultValue={defaultValue ?? ""} {...rest} /></label>
);

export function CallReportForm({ b, employeeName, employeeTz, nowDate, nowTime, campaignName, disabled }: {
  b: BizForForm; employeeName: string; employeeTz: string; nowDate: string; nowTime: string; campaignName: string; disabled?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const intent = useRef<"save" | "next">("save");
  const [clientKey, setClientKey] = useState(key);
  const [saved, setSaved] = useState<string | null>(null);
  const [state, run, pending] = useActionState<SaveResult, FormData>(submitReport, {});
  const [verify, setVerify] = useState(b.verifyStatus === "correct" ? "correct" : "not_verified");
  const [outcome, setOutcome] = useState("");
  const [position, setPosition] = useState("");
  const [placement, setPlacement] = useState("not_discussed");
  const [promo, setPromo] = useState("not_discussed");
  const [followUp, setFollowUp] = useState("no");
  const [cb, setCb] = useState({ d: "", t: "" });
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (state.ok) {
      setSaved(state.reportNo ?? "saved");
      if (intent.current === "next") router.push(state.nextId ? `/campaign-outreach?b=${state.nextId}&saved=${encodeURIComponent(state.reportNo ?? "")}` : `/campaign-outreach?done=1&saved=${encodeURIComponent(state.reportNo ?? "")}`);
      else router.refresh();
    }
  }, [state, router]);

  // Any change after a save starts a NEW report (a new history row) — a plain re-click never double-saves.
  const touched = () => { if (saved) { setSaved(null); setClientKey(key()); } };
  const needsContact = outcome && !NO_CONTACT.has(outcome) && outcome !== "owner_unavailable" && outcome !== "do_not_contact";
  useEffect(() => { if (outcome === "follow_up" || outcome === "owner_unavailable") setFollowUp("yes"); }, [outcome]);

  let localCb = "";
  if (cb.d && cb.t && employeeTz !== "America/Chicago") {
    try { localCb = chicagoToUtc(cb.d, cb.t).toLocaleString("en-US", { timeZone: employeeTz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch { localCb = ""; }
  }

  function copyReport() {
    const fd = new FormData(formRef.current!);
    const g = (k: string) => String(fd.get(k) ?? "").trim();
    const lines = [
      `NEAREST — CAMPAIGN OUTREACH CALL REPORT`, `Campaign: ${campaignName}`, `Employee: ${employeeName}`, `Call: ${g("calledDate")} ${g("calledTime")} (Texas Central Time, employee-reported)`, ``,
      `Business: ${b.name} (${b.businessId})`, `Phone: ${b.phone ?? "Not Available"}`, `Address: ${fullAddress(b) || "Not Available"}${b.county ? ` · ${b.county} County` : ""}`, ``,
      `Location verification: ${VERIFY[g("verify")] ?? ""}`,
      ...(g("verify") === "needs_update" ? [`Corrected: ${["u_name", "u_street", "u_suite", "u_city", "u_state", "u_zip", "u_county", "u_phone"].map(g).filter(Boolean).join(", ")}`] : []),
      ...(g("verify") === "different_location" ? [`Different location: ${["d_name", "d_street", "d_suite", "d_city", "d_state", "d_zip", "d_county", "d_phone"].map(g).filter(Boolean).join(", ")}`, `Contact there: ${g("d_contact")}`, `Reason: ${g("d_reason")}`] : []),
      `Store hours: ${g("storeHours") || "—"}`,
      `Spoke with: ${g("contactName") || "—"}${g("contactPosition") ? ` (${POSITIONS[g("contactPosition")]})` : ""}`,
      ...(g("decisionMaker") ? [`Owner / decision-maker: ${g("decisionMaker")}`] : []),
      ...(g("altPhone") ? [`Alternative phone: ${g("altPhone")}`] : []), ...(g("contactEmail") ? [`Email: ${g("contactEmail")}`] : []),
      ...(g("bestTime") ? [`Best time to reach the owner: ${g("bestTime")}`] : []), ...(g("preferredContact") ? [`Preferred contact: ${g("preferredContact")}`] : []),
      `Outcome: ${OUTCOMES[g("outcome")] ?? "—"}`,
      `Material placement: ${PLACEMENT[g("placement")] ?? ""}`,
      ...(g("p_spot") || g("p_instructions") ? [`Placement: ${[PLACE_SPOTS[g("p_spot")], g("p_otherSpot")].filter(Boolean).join(" — ")}${g("p_instructions") ? ` · Delivery: ${g("p_instructions")}` : ""}`] : []),
      `Business promotion: ${PROMO_ANSWER[g("promo")] ?? ""}${g("pr_repName") ? ` (by ${g("pr_repName")})` : ""}`,
      ``, `Notes:`, g("notes") || "—", ``,
      `Follow-up: ${g("followUp") === "yes" ? `Yes — ${g("cbDate")} ${g("cbTime")} Texas Central Time${g("fuReason") ? ` · ${g("fuReason")}` : ""}` : "No"}`,
      ...(saved ? [`Report ID: ${saved}`] : []),
    ];
    navigator.clipboard?.writeText(lines.join("\n")).then(() => { setCopied("Copied."); setTimeout(() => setCopied(""), 2500); }, () => setCopied("Couldn't copy — select the text and copy it yourself."));
  }

  if (disabled) return <div className="card"><p className="b" style={{ margin: 0 }}>{disabled}</p></div>;
  return (
    <form ref={formRef} action={run} onChange={touched} className="opts" style={{ gap: 16 }}>
      <input type="hidden" name="businessId" value={b.id} />
      <input type="hidden" name="clientKey" value={clientKey} />

      <section className="card" aria-labelledby="h-verify">
        <h3 id="h-verify">Campaign location verification</h3>
        <p className="sm" style={{ margin: 0 }}><b>{fullAddress(b) || <span className="na">Not Available</span>}</b>{b.county ? <span className="muted"> · {b.county} County</span> : null}</p>
        <p className="sm b" style={{ margin: 0 }}>Is the business and campaign location information correct?</p>
        <div className="opts">{Object.entries(VERIFY).map(([k, l]) => <Opt key={k} name="verify" value={k} label={l} checked={verify === k} onChange={setVerify} />)}</div>
        {verify === "needs_update" && (
          <div className="sub">
            <In label="Business name" name="u_name" defaultValue={b.name} /><In label="Street address" name="u_street" defaultValue={b.street} />
            <In label="Suite or unit" name="u_suite" defaultValue={b.suite} /><In label="City" name="u_city" defaultValue={b.city} />
            <In label="State" name="u_state" defaultValue={b.state ?? "TX"} /><In label="ZIP code" name="u_zip" defaultValue={b.zip} inputMode="numeric" maxLength={5} />
            <In label="County" name="u_county" defaultValue={b.county} /><In label="Telephone" name="u_phone" defaultValue={b.phone} type="tel" />
          </div>
        )}
        {verify === "different_location" && (
          <div className="sub">
            <In label="Business name" name="d_name" defaultValue={b.name} /><In label="New street address" name="d_street" />
            <In label="Suite or unit" name="d_suite" /><In label="City" name="d_city" /><In label="State" name="d_state" defaultValue="TX" />
            <In label="ZIP code" name="d_zip" inputMode="numeric" maxLength={5} /><In label="County (if known)" name="d_county" />
            <In label="Telephone" name="d_phone" type="tel" /><In label="Contact person" name="d_contact" />
            <label className="f" style={{ gridColumn: "1 / -1" }}>Reason for location change<input type="text" name="d_reason" /></label>
          </div>
        )}
        <In label="Store hours (open – close)" name="storeHours" defaultValue={b.storeHours} placeholder="e.g. 5:00 AM – 12:00 PM daily" />
      </section>

      <section className="card" aria-labelledby="h-contact">
        <h3 id="h-contact">Who did you speak with?</h3>
        <In label={`Contact person's name${needsContact ? " (required)" : ""}`} name="contactName" required={!!needsContact} />
        <p className="sm b" style={{ margin: 0 }}>Position</p>
        <div className="row">{Object.entries(POSITIONS).map(([k, l]) => <Opt key={k} name="contactPosition" value={k} label={l} checked={position === k} onChange={setPosition} />)}</div>
        <details className="sec"><summary>More contact details (optional)</summary>
          <div className="sub" style={{ marginTop: 8 }}>
            <In label="Owner or decision-maker name" name="decisionMaker" defaultValue={b.ownerName} />
            <In label="Alternative telephone" name="altPhone" type="tel" />
            <label className="f">Preferred contact method<select name="preferredContact" defaultValue=""><option value="">—</option>{CONTACT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <In label="Business email" name="contactEmail" type="email" defaultValue={b.email} />
            <In label="Best time to contact the owner" name="bestTime" placeholder="e.g. Tuesdays after 10 AM" />
            <In label="Contact availability" name="availability" />
          </div>
        </details>
      </section>

      <section className="card" aria-labelledby="h-outcome">
        <h3 id="h-outcome">Call outcome</h3>
        <select name="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)} required aria-label="Call outcome" style={{ fontSize: 16, fontWeight: 700 }}>
          <option value="">Choose the outcome…</option>{Object.entries(OUTCOMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {outcome === "confirmed" && <p className="xs muted" style={{ margin: 0 }}>Confirmed participation must come from the owner or an authorized representative, and they must agree to host the materials.</p>}
        {outcome === "interested" && <p className="xs muted" style={{ margin: 0 }}>Interested isn&apos;t a confirmation yet — schedule a follow-up with the owner.</p>}
        <div className="row"><In label="Call date (Texas)" name="calledDate" type="date" defaultValue={nowDate} /><In label="Call time (Texas)" name="calledTime" type="time" defaultValue={nowTime} />
          <In label="Call length (min, optional)" name="duration" type="number" min={0} max={240} style={{ width: 110 }} /></div>
        <p className="xs muted" style={{ margin: 0 }}>Calls are made outside Nearest, so times and lengths are what you report.</p>
      </section>

      <section className="card" aria-labelledby="h-place">
        <h3 id="h-place">Campaign material placement</h3>
        <p className="sm b" style={{ margin: 0 }}>Did the business agree to host the campaign materials?</p>
        <div className="opts">{Object.entries(PLACEMENT).map(([k, l]) => <Opt key={k} name="placement" value={k} label={l} checked={placement === k} onChange={setPlacement} />)}</div>
        {(placement === "approved" || placement === "pending") && (
          <div className="sub">
            <In label="Authorized contact name" name="p_contactName" /><label className="f">Authorized contact position<select name="p_contactPosition" defaultValue="">{[["", "—"], ...Object.entries(POSITIONS)].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="f">Preferred placement<select name="p_spot" defaultValue=""><option value="">They&apos;ll decide when materials arrive</option>{Object.entries(PLACE_SPOTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <In label="Other preferred location" name="p_otherSpot" />
            <label className="f" style={{ gridColumn: "1 / -1" }}>Delivery instructions<input type="text" name="p_instructions" placeholder="Best entrance, who to ask for…" /></label>
            <In label="Preferred delivery date (optional)" name="p_date" type="date" /><In label="Preferred delivery time (optional)" name="p_time" type="time" />
            <In label="Special requirements" name="p_special" /><In label="Additional notes" name="p_notes" />
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="h-promo">
        <h3 id="h-promo">Complimentary business promotion</h3>
        <p className="sm b" style={{ margin: 0 }}>Would the business be willing to allow Nearest to promote its company and location on our website and campaign platforms?</p>
        <div className="opts">{Object.entries(PROMO_ANSWER).map(([k, l]) => <Opt key={k} name="promo" value={k} label={l} checked={promo === k} onChange={setPromo} />)}</div>
        {(promo === "granted" || promo === "pending") && (
          <>
            <div className="sub">
              <In label={`Authorized representative's name${promo === "granted" ? " (required)" : ""}`} name="pr_repName" required={promo === "granted"} />
              <label className="f">Their position<select name="pr_repPosition" defaultValue="">{[["", "—"], ...Object.entries(POSITIONS)].map(([k, l]) => <option key={k} value={l}>{l}</option>)}</select></label>
              <In label="Permission date" name="pr_date" type="date" defaultValue={nowDate} /><In label="Public business name" name="pr_publicName" defaultValue={b.name} />
              <In label="Public street address" name="pr_street" defaultValue={b.street} /><In label="Suite or unit" name="pr_suite" defaultValue={b.suite} />
              <In label="City" name="pr_city" defaultValue={b.city} /><In label="State" name="pr_state" defaultValue={b.state ?? "TX"} />
              <In label="ZIP code" name="pr_zip" defaultValue={b.zip} /><In label="Public telephone" name="pr_phone" defaultValue={b.phone} />
              <In label="Website" name="pr_website" defaultValue={b.website} /><In label="Instagram" name="pr_instagram" defaultValue={b.instagram} />
              <In label="Facebook" name="pr_facebook" defaultValue={b.facebook} /><In label="Promotional preferences" name="pr_preferences" />
              <label className="f" style={{ gridColumn: "1 / -1" }}>Business description<input type="text" name="pr_description" maxLength={300} /></label>
            </div>
            <p className="sm b" style={{ margin: "6px 0 0" }}>Separate permissions (don&apos;t assume these)</p>
            <div className="sub">
              {[["pr_logo", "Use the business logo"], ["pr_storefront", "Storefront photos"], ["pr_interior", "Interior photos"], ["pr_provided", "Photos the business provides"]].map(([n, l]) => (
                <label key={n} className="opt"><input type="checkbox" name={n} value="1" /> <span>{l}</span></label>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="h-notes">
        <h3 id="h-notes">Conversation notes</h3>
        <textarea name="notes" placeholder="Conversation details, questions, concerns, address corrections, placement preferences or additional information..." aria-label="Conversation notes" />
        <p className="sm b" style={{ margin: 0 }}>Is a follow-up required?</p>
        <div className="row">{[["yes", "Yes"], ["no", "No"]].map(([k, l]) => <Opt key={k} name="followUp" value={k} label={l} checked={followUp === k} onChange={setFollowUp} />)}</div>
        {followUp === "yes" && (
          <>
            <div className="sub">
              <label className="f">Callback date<input type="date" name="cbDate" min={nowDate} required value={cb.d} onChange={(e) => setCb({ ...cb, d: e.target.value })} /></label>
              <label className="f">Callback time — Texas Central Time<input type="time" name="cbTime" required value={cb.t} onChange={(e) => setCb({ ...cb, t: e.target.value })} /></label>
              <In label="Follow-up reason" name="fuReason" placeholder="e.g. Owner in after 2 PM" />
              <label className="f">Priority<select name="fuPriority" defaultValue="normal"><option value="normal">Normal</option><option value="high">High</option></select></label>
            </div>
            <p className="xs muted" style={{ margin: 0 }}>Callback times are Texas (Central) time — the business&apos;s local time.{localCb ? ` That's ${localCb} where you are.` : ""}</p>
          </>
        )}
      </section>

      <div className="cobar" role="group" aria-label="Call report actions">
        <button className="btn" type="submit" disabled={pending} onClick={() => { intent.current = "save"; }}>{pending && intent.current === "save" ? "Saving…" : saved ? "Saved ✓" : "Save Call Report"}</button>
        <button className="btn ghost" type="button" onClick={copyReport}>Copy Call Report</button>
        {saved
          ? <button className="btn" type="button" onClick={() => router.push(state.nextId ? `/campaign-outreach?b=${state.nextId}` : "/campaign-outreach?done=1")}>Next Business →</button>
          : <button className="btn" type="submit" disabled={pending} onClick={() => { intent.current = "next"; }}>{pending && intent.current === "next" ? "Saving…" : "Save and Next Business →"}</button>}
        <span role="status" className={state.error ? "err" : "ok"} style={{ alignSelf: "center" }}>{state.error ?? (copied || (saved ? state.ok : ""))}</span>
      </div>
    </form>
  );
}
