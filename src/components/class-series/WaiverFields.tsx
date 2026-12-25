import { WAIVER_SECTIONS, whoFor } from "@/lib/class-waiver";

/**
 * The class waiver fields (models 18+ sign their own; a parent/guardian signs for under 18). Plain inputs read by
 * readWaiver() in src/app/class-series-actions.ts. The photo/video/promotional consent is separate from the service
 * consent and every part of it can be answered No.
 */
export function WaiverFields({ signer, first }: { signer: "self" | "guardian"; first?: string | null }) {
  const who = whoFor(signer, first);
  const S = WAIVER_SECTIONS;
  const YesNo = ({ name, label }: { name: string; label: string }) => (
    <div className="col" style={{ gap: 4 }}>
      <span className="small">{label}</span>
      <div className="row" style={{ gap: 14 }}>
        <label className="check"><input type="radio" name={name} value="yes" required /> <span>Yes</span></label>
        <label className="check"><input type="radio" name={name} value="no" /> <span>No</span></label>
      </div>
    </div>
  );
  return (
    <div className="col" style={{ gap: 12 }}>
      <input type="hidden" name="w_present" value="1" />
      <div className="card" style={{ gap: 6 }}>
        <span className="b">{S.service.title}</span>
        <span className="xs muted">{S.service.text(who === "me" ? "me" : who)}</span>
        <label className="check"><input type="checkbox" name="w_service" required /> <span>{S.service.box(who === "me" ? "me" : who)}</span></label>
      </div>
      <div className="card" style={{ gap: 6 }}>
        <span className="b">{S.participation.title}</span>
        <span className="xs muted">{S.participation.text(who)}</span>
        <label className="check"><input type="checkbox" name="w_participation" required /> <span>{S.participation.box()}</span></label>
      </div>
      <div className="card" style={{ gap: 6 }}>
        <span className="b">{S.allergies.title}</span>
        <span className="xs muted">{S.allergies.text()}</span>
        <YesNo name="w_allergies" label={signer === "self" ? "Do you have any allergies or scalp sensitivities?" : `Does ${who} have any allergies or scalp sensitivities?`} />
        <label className="field"><span>If yes, tell us what they are</span><textarea name="w_allergy_text" rows={2} maxLength={1000} /></label>
      </div>
      <div className="card" style={{ gap: 8 }}>
        <span className="b">{S.media.title}</span>
        <span className="xs muted">{S.media.text()}</span>
        <YesNo name="w_photo" label={S.media.photo} />
        <YesNo name="w_video" label={S.media.video} />
        <YesNo name="w_promo" label={S.media.promo} />
      </div>
      <label className="field"><span>Signature — type your full name</span><input name="w_signature" required maxLength={120} autoComplete="name" /></label>
      <span className="xs muted">Signed electronically today, {new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" })}. Your name, the date and time are saved with the waiver.</span>
    </div>
  );
}
