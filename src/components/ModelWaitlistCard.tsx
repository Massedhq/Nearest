import { ActionForm } from "@/components/ActionForm";
import { joinModelWaitlist } from "@/app/model-waitlist-actions";
import { US_STATES } from "@/lib/markets";
import { InviteStudentButton } from "@/components/InviteStudentButton";

/**
 * "I am not a student" (2026-12-27, owner): non-students sign up to participate as a model — no account needed.
 * Owner wording: students get priority; for a guaranteed seat, invite a student you know and attend together.
 * Never called a "waitlist" on screen.
 */
export function ModelWaitlistCard({ inviteUrl }: { inviteUrl: string }) {
  return (
    <div className="card" id="model-signup" style={{ gap: 10 }}>
      <span className="disp h2">Not a student? You can still be a model.</span>
      <span className="small muted">Students get priority for model spots. Want a guaranteed seat? Invite a student you know and attend the class together.</span>
      <InviteStudentButton url={inviteUrl} />
      <details>
        <summary className="btn ghost" style={{ listStyle: "none", textAlign: "center", cursor: "pointer" }}>Sign up as a non-student model</summary>
        <ActionForm action={joinModelWaitlist} submitLabel="Sign me up" className="col g12">
          <div className="field" style={{ marginTop: 12 }}><label htmlFor="mw-name">Your name</label><input id="mw-name" name="name" required maxLength={120} autoComplete="name" /></div>
          <div className="field"><label htmlFor="mw-email">Email</label><input id="mw-email" name="email" type="email" required maxLength={200} autoComplete="email" /></div>
          <div className="row" style={{ gap: 10 }}>
            <div className="field grow"><label htmlFor="mw-city">City</label><input id="mw-city" name="city" required maxLength={80} autoComplete="address-level2" /></div>
            <div className="field" style={{ width: 130 }}><label htmlFor="mw-state">State</label>
              <select id="mw-state" name="state" defaultValue="TX">{US_STATES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select>
            </div>
          </div>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
          <label className="row small" style={{ gap: 10, alignItems: "flex-start" }}><input type="checkbox" name="adult" required style={{ marginTop: 3 }} /> <span>I am 18 or older.</span></label>
          <label className="row small" style={{ gap: 10, alignItems: "flex-start" }}><input type="checkbox" name="agree" required style={{ marginTop: 3 }} /> <span>Nearest can email me when a model spot opens for me.</span></label>
        </ActionForm>
      </details>
    </div>
  );
}
