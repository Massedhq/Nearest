"use client";
import { useActionState, useState } from "react";
import { registerForClass, joinCityWaitlist, checkClassCity, type RegisterState } from "@/app/class-series-actions";
import { Icon } from "@/components/Icon";

const STANDBY = "Students get priority. You'll be on standby. You can get a guaranteed confirmed seat by bringing a student, or by having a student or hairstylist registered for the class.";

type D = { id: string; label: string; proLeft: number; studentLeft: number; proSeats: number; studentSeats: number };
type Bag = { items: { name: string; qty: number }[]; price: string } | null;

/** Pick professional or student, a Sunday (and a ZIP for professionals), then sign up / sign in — or hold right away. */
export function RegisterForm({ seriesId, dates, signedIn, fixedSide, ready, knownCity, bag, again, preview, eligibility = "students", standby = false }: {
  seriesId: string; dates: D[]; signedIn: boolean; fixedSide?: "pro" | "student" | null; ready: boolean;
  knownCity?: { id: number; name: string; left: number; cap: number; mine: boolean } | null; bag: Bag; again?: boolean; preview?: boolean; eligibility?: "students" | "nonstudents" | "everyone"; standby?: boolean;
}) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerForClass, {});
  const [side, setSide] = useState<"pro" | "student">(fixedSide ?? "student");
  const firstOpen = dates.find((d) => standby || (side === "pro" ? d.proLeft : d.studentLeft) > 0)?.id ?? "";
  const [dateId, setDateId] = useState(firstOpen);
  const [zip, setZip] = useState("");
  const [city, setCity] = useState<{ cityId?: number; city?: string; left?: number; cap?: number; mine?: boolean; error?: string } | null>(null);
  const word = side === "pro" ? "approved" : "verified";
  // Standby (non-students on a students-first class) never takes a student's spot, so every date can be picked.
  const chosenOpen = dates.find((d) => d.id === dateId && (standby || (side === "pro" ? d.proLeft : d.studentLeft) > 0));

  async function onZip(v: string) {
    const z = v.replace(/\D/g, "").slice(0, 5);
    setZip(z);
    setCity(null);
    if (z.length === 5 && !preview) setCity(await checkClassCity(z, seriesId));
  }
  const cityInfo = knownCity ? { cityId: knownCity.id, city: knownCity.name, left: knownCity.left, cap: knownCity.cap, mine: knownCity.mine } : city;
  const cityFull = side === "pro" && cityInfo && !cityInfo.error && !cityInfo.mine && cityInfo.left !== undefined && cityInfo.left <= 0;

  return (
    <div className="col" style={{ gap: 12 }}>
      <form action={action} className="col" style={{ gap: 12 }}>
        <span className="eyebrow">{side === "student" ? (again ? "Register again to be a model" : "Register to be a model") : again ? "Register again" : "Register for the class"}</span>
        <input type="hidden" name="side" value={side} />
        <input type="hidden" name="dateId" value={dateId} />
        {!fixedSide && (
          <div className="row" role="radiogroup" aria-label="I'm a" style={{ border: "1px solid #333", borderRadius: 99, padding: 4, gap: 4 }}>
            {(["pro", "student"] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={side === k} onClick={() => { setSide(k); setDateId(dates.find((d) => (k === "pro" ? d.proLeft : d.studentLeft) > 0)?.id ?? ""); }}
                style={{ flex: 1, padding: "9px 0", borderRadius: 99, border: 0, fontWeight: 700, background: side === k ? "#EFEBE4" : "transparent", color: side === k ? "#000" : "inherit" }}>
                {k === "pro" ? "Professional" : "Student"}
              </button>
            ))}
          </div>
        )}
        {side === "pro" && !knownCity && (
          <label className="field"><span>Your ZIP code</span>
            <input name="zip" inputMode="numeric" autoComplete="postal-code" value={zip} onChange={(e) => onZip(e.target.value)} placeholder="76051" required />
          </label>
        )}
        {side === "pro" && cityInfo?.error && <p className="err">{cityInfo.error}</p>}
        {side === "pro" && cityInfo && !cityInfo.error && cityInfo.left !== undefined && (
          <div className={`card ${cityFull ? "bad" : "ok"}`} style={{ gap: 6 }}>
            <span className="eyebrow">{cityInfo.city} · Hair</span>
            <span className="b">{cityInfo.mine ? "Your spot in this city is already yours" : cityFull ? `Hair is full in ${cityInfo.city}` : `${cityInfo.left} of ${cityInfo.cap} First In spots left`}</span>
            <span className="xs muted">{cityFull ? `All ${cityInfo.cap} First In spots for hair in ${cityInfo.city} are taken, so we can't hold a class seat for this city right now.` : "Same city limit as joining Nearest. Held class seats count toward it."}</span>
          </div>
        )}
        {!cityFull && (
          <>
            <span className="small b">Pick your Sunday</span>
            <div className="chips">
              {dates.map((d) => {
                const left = side === "pro" ? d.proLeft : d.studentLeft;
                const on = d.id === dateId;
                return (
                  <button key={d.id} type="button" disabled={left <= 0 && !standby} onClick={() => setDateId(d.id)}
                    style={{ border: `1px solid ${on ? "#EFEBE4" : "#333"}`, background: on ? "#EFEBE4" : "transparent", color: on ? "#000" : "inherit", borderRadius: 12, padding: "8px 10px", fontWeight: 700, fontSize: 12, lineHeight: 1.25, opacity: left <= 0 && !standby ? 0.4 : 1, textDecoration: left <= 0 && !standby ? "line-through" : "none" }}>
                    {d.label}<span style={{ display: "block", fontWeight: 600, fontSize: 10.5, opacity: 0.75 }}>{left <= 0 ? "Full" : `${left} left`}</span>
                  </button>
                );
              })}
            </div>
            {standby && <div className="card" style={{ gap: 4 }}><span className="small">{STANDBY}</span></div>}
            {dates.length > 0 && !chosenOpen && <p className="small muted">Every Sunday is full for {side === "pro" ? "professionals" : "students"} right now.</p>}
            <div className="card" style={{ gap: 4 }}>
              <span className="row small b"><Icon name="mail" size="s" /> Everything comes by email</span>
              <span className="xs muted">Your {side === "pro" ? "approval" : "verification"}, your sign-up and your class details are all sent to your email.</span>
            </div>
            {preview && <p className="xs muted">Preview — the buttons work once the class is live.</p>}
            {bag && ready && side === "pro" && (
              <div className="card warn" style={{ gap: 6 }}>
                <span className="eyebrow">Optional</span><span className="b">Add the class bag</span>
                <span className="xs muted">Keep the tools to recreate the look. Not needed to attend — the class itself is free.</span>
                {bag.items.map((i) => <span key={i.name} className="row between small"><span>{i.name}</span><span className="muted">× {i.qty}</span></span>)}
                <label className="check"><input type="checkbox" name="bag" /> <span>Add the bag · <b>{bag.price}</b></span></label>
              </div>
            )}
            {ready && side === "pro" ? (
              <label className="check"><input type="checkbox" name="consent" required /> <span>I agree to the class rules.</span></label>
            ) : ready && standby ? (
              <label className="check"><input type="checkbox" name="agree" required /> <span>I understand I&apos;m on standby until my seat is confirmed.</span></label>
            ) : ready ? null : (
              <label className="check"><input type="checkbox" name="agree" required /> <span>{side === "student" && eligibility === "nonstudents" ? "I understand I need a Nearest account to hold my spot, then I finish signing up for the model call." : <>I understand my spot is held until I&apos;m {word}. Once I&apos;m {word} I have <b>24 hours</b> to come back and sign up, or I lose my spot.</>}</span></label>
            )}
            {state.error && !state.full && <p className="err" role="alert">{state.error}</p>}
            {state.error && state.full === "date" && <p className="err" role="alert">{state.error}</p>}
            {signedIn ? (
              <button className="btn" disabled={pending || !chosenOpen || preview}>{pending ? "Saving…" : standby ? "Hold my spot on standby" : ready && side === "pro" ? "Sign up for the class" : ready ? "Continue to sign up" : "Hold my spot"}</button>
            ) : (
              <>
                {side === "student" && eligibility === "everyone" ? (
                  <>
                    <button className="btn" name="go" value="signup" disabled={pending || !chosenOpen || preview}>{pending ? "One moment…" : "I'm a student — create my account"}</button>
                    <button className="btn ghost" name="go" value="join" disabled={pending || !chosenOpen || preview}>I&apos;m not a student — create my account</button>
                  </>
                ) : side === "student" && eligibility === "students" ? (
                  <>
                    <button className="btn" name="go" value="signup" disabled={pending || !chosenOpen || preview}>{pending ? "One moment…" : "I'm a student — create my account"}</button>
                    <button className="btn ghost" name="go" value="join" disabled={pending || !dateId || preview}>I&apos;m not a student — hold my spot on standby</button>
                    <span className="xs muted" style={{ textAlign: "center" }}>{STANDBY}</span>
                  </>
                ) : (
                  <button className="btn" name="go" value="signup" disabled={pending || !chosenOpen || preview}>{pending ? "One moment…" : side === "student" && eligibility === "students" ? "Create my student account" : "Create my Nearest account"}</button>
                )}
                <button className="link small" name="go" value="signin" disabled={pending || !chosenOpen || preview} style={{ background: "none", border: 0, textAlign: "center" }}>Already have an account? <u>Sign in</u></button>
              </>
            )}
          </>
        )}
      </form>
      {(cityFull || state.full === "city") && (state.cityId || cityInfo) && (
        <form action={joinCityWaitlist} className="col" style={{ gap: 6 }}>
          {state.full === "city" && state.error && <p className="err" role="alert">{state.error}</p>}
          <input type="hidden" name="cityId" value={state.cityId ?? cityInfo?.cityId ?? ""} />
          <input type="hidden" name="seriesId" value={seriesId} />
          <button className="btn">Join the {state.cityName ?? cityInfo?.city ?? "city"} waitlist</button>
          <span className="xs muted" style={{ textAlign: "center" }}>We&apos;ll email you if a hair spot opens. Professionals who already have their spot in this city can still register.</span>
        </form>
      )}
    </div>
  );
}
