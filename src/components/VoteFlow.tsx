"use client";
import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { voteCities, voteSchools, voteServices, submitVote, enterVoucher, saveVoucherSource, shareWithFriend } from "@/app/vote-actions";
import { FriendShare } from "@/components/FriendShare";
import type { ShareLink } from "@/lib/friend-share";
import { RewardWheel } from "@/components/RewardWheel";
import { ScratchOff } from "@/components/ScratchOff";
import { track } from "@/components/AdTags";
import { TapCardButton, type CardFill } from "@/components/TapCardButton";

type City = { id: number; name: string };
type School = { id: number; name: string; type: string | null };
type Svc = { name: string; fromCents: number | null; near: boolean };
type Src = { id: string; name: string; street: string | null; city: string | null; state: string | null };
const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

/**
 * /card — "YOUR CITY. YOUR CHOICE." (Nearest GRANTED Certificate Voucher, 2026-11-11). Kept short on purpose:
 * welcome → where you live + school → services → thank you + voucher number/code → where you got the card (that
 * distributor's places + "<Name> gave it to me directly") → scratch-off / finish creating the account.
 * No account, county, graduation year, ID or parent approval is needed to vote.
 */
export function VoteFlow({ states, signedIn, online = false, tap, friend = false, friendEnded = false, poster, gift = false, giftEnded = false, gold = false, goldMessage, goldName, cardFill }: { states: string[]; signedIn: boolean; online?: boolean; tap?: { name: string }; friend?: boolean; friendEnded?: boolean; poster?: { name: string }; gift?: boolean; giftEnded?: boolean; gold?: boolean; goldMessage?: { title: string; body?: string }; goldName?: string; cardFill?: { number: string; dots: number } }) {
  const [step, setStep] = useState<"start" | "where" | "services" | "thanks">("start");
  const [state, setState] = useState("TX");
  const [cities, setCities] = useState<City[]>([]);
  const [cityText, setCityText] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [schoolOther, setSchoolOther] = useState("");
  const [svcs, setSvcs] = useState<Svc[]>([]);
  const [picks, setPicks] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const [num, setNum] = useState("");
  const [code, setCode] = useState("");
  // NFC tap (2026-12-22): the number + a short-lived key from the server — the code itself never reaches the phone.
  const [tapKey, setTapKey] = useState<{ token: string; dots: number } | null>(null);
  const fill = (f: CardFill) => { setErr(""); setNum(f.number.replace(/(\d{4})(?=\d)/g, "$1 ")); setCode(""); setTapKey({ token: f.token, dots: f.dots }); };
  const [saved, setSaved] = useState<{ ok: string; signedIn: boolean; scratch?: boolean } | null>(null);
  // Share with a friend: set when a friend's link was on a voucher certificate (shown like a typed-in voucher, no scratch).
  const [friendVoucher, setFriendVoucher] = useState(false);
  // Community poster with no discount left (the vote still counts).
  const [note, setNote] = useState("");
  const [share, setShare] = useState<ShareLink | null>(null);
  const [ask, setAsk] = useState<{ name: string; places: Src[] } | null>(null);
  const [srcQ, setSrcQ] = useState("");
  const [src, setSrc] = useState("");
  const [srcText, setSrcText] = useState("");

  const city = cities.find((c) => c.name.toLowerCase() === cityText.trim().toLowerCase()) ?? null;
  useEffect(() => { if (state) start(async () => { setCities(await voteCities(state)); }); }, [state]);
  const srcLabel = (o: Src) => `${o.name} — ${[o.street, o.city, o.state].filter(Boolean).join(", ")}`;
  const sources = ask?.places ?? [];
  const shownSources = srcQ.trim() ? sources.filter((o) => o.id === src || srcLabel(o).toLowerCase().includes(srcQ.trim().toLowerCase())) : sources;
  useEffect(() => {
    setSchoolId(null); setSchools([]);
    if (city) start(async () => { setSchools(await voteSchools(city.id)); });
  }, [city?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toServices = () => {
    setErr("");
    if (!city) return setErr("Start typing the city you live in and pick it from the list.");
    if (!schoolId && !schoolOther.trim()) return setErr("Choose your school, or type it if it isn't listed.");
    start(async () => { setSvcs(await voteServices(city.id)); setStep("services"); window.scrollTo(0, 0); });
  };
  const vote = () => {
    setErr("");
    if (!picks.length) return setErr("Pick at least one service.");
    start(async () => {
      const r = await submitVote({ state, cityId: city!.id, schoolId, schoolOther, categories: picks, online, tap: !!tap, friend, poster: !!poster, gift, gold });
      if ("error" in r) return setErr(r.error);
      if (online && r.eventId) track("Vote", r.eventId);
      if (r.voucher) { setFriendVoucher(true); if ("error" in r.voucher) setErr(r.voucher.error); else setSaved(r.voucher); }
      if (r.note) setNote(r.note);
      setStep("thanks"); window.scrollTo(0, 0);
    });
  };
  const addVoucher = () => {
    setErr("");
    start(async () => {
      const r = await enterVoucher(num, code, tapKey?.token);
      if ("error" in r) return setErr(r.error);
      if ("source" in r) { setAsk(r.source); setSrc(""); setSrcText(""); setSrcQ(""); return; }
      setSaved(r);
      if (!r.scratch) shareWithFriend().then(setShare).catch(() => null);
    });
  };
  const addSource = () => {
    setErr("");
    if (!src) return setErr("Choose where you got your card.");
    start(async () => {
      const r = await saveVoucherSource(src, srcText);
      if ("error" in r) return setErr(r.error);
      setAsk(null); setSaved(r);
      if (!r.scratch) shareWithFriend().then(setShare).catch(() => null);
    });
  };

  const Head = () => (
    <div style={{ display: "flex", justifyContent: "center", paddingTop: 6 }}>
      <Image src="/brand/nearest-wordmark.png" alt="Nearest" width={150} height={44} style={{ objectFit: "contain" }} priority />
    </div>
  );

  if (step === "start") return (
    <div className="body" style={{ gap: 16, maxWidth: 480, margin: "0 auto", width: "100%" }}>
      <Head />
      <span className="eyebrow" style={{ textAlign: "center" }}>{poster ? "Vote to bring student prices to your city" : gift ? "Nearest GRANTED — Parent Gift" : gold ? "Nearest GRANTED Black Card" : "Nearest GRANTED Certificate Voucher"}</span>
      {gold && !goldMessage && <span className="xs muted" style={{ textAlign: "center" }}>Vote, then create your free account (or sign in) to receive your Black Card reward. Then pass the card to another student.</span>}
      {goldMessage && <div className="lightbox" role="status" style={{ gap: 4, textAlign: "center" }}><b>{goldMessage.title}</b>{goldMessage.body && <span className="xs">{goldMessage.body}</span>}</div>}
      {gift && <span className="xs muted" style={{ textAlign: "center" }}>A free-service gift for you — vote, then create your free account to receive it.</span>}
      {giftEnded && <span className="xs muted" style={{ textAlign: "center" }}>This gift card&apos;s campaign has ended. You can still vote and create your free Nearest account.</span>}
      {tap && <span className="xs muted" style={{ textAlign: "center" }}>Shared with you by {tap.name} from Nearest</span>}
      {friend && <span className="xs muted" style={{ textAlign: "center" }}>A friend shared their Nearest GRANTED card with you — vote, then get your own reward.</span>}
      {friendEnded && <span className="xs muted" style={{ textAlign: "center" }}>That share link has been used up or ended. You can still vote — and if you have a GRANTED card, enter its number and code after.</span>}
      <h1 className="disp h1" style={{ textAlign: "center", margin: 0 }}>YOUR CITY.<br />YOUR CHOICE.</h1>
      <p className="muted" style={{ textAlign: "center", margin: 0 }}>Help us bring the beauty, grooming, wellness, and self-care professionals you want to your city at student-friendly prices.</p>
      <button className="btn" type="button" onClick={() => setStep("where")}>Let&apos;s get started</button>
      <p className="xs muted" style={{ textAlign: "center", margin: 0 }}>Takes under a minute. No account needed to vote. Already have an account? <Link className="link" href="/sign-in?redirect_url=/cards">Sign in</Link></p>
    </div>
  );

  if (step === "where") return (
    <div className="body" style={{ gap: 14, maxWidth: 480, margin: "0 auto", width: "100%" }}>
      <Head />
      <div className="steps"><span className="on" /><span /><span /></div>
      <h1 className="disp h2" style={{ margin: 0 }}>Where do you live and go to school?</h1>
      <div className="field"><label htmlFor="v-state">State</label>
        <select id="v-state" value={state} onChange={(e) => { setState(e.target.value); setCityText(""); }}>
          {states.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="v-city">City you live in</label>
        <input id="v-city" list="v-cities" autoComplete="off" placeholder="Start typing your city" value={cityText} onChange={(e) => setCityText(e.target.value)} />
        <datalist id="v-cities">{cities.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      </div>
      <div className="field"><label htmlFor="v-school">School</label>
        <select id="v-school" value={schoolId ?? ""} disabled={!city} onChange={(e) => { setSchoolId(e.target.value ? Number(e.target.value) : null); if (e.target.value) setSchoolOther(""); }}>
          <option value="">{city ? (schools.length ? "Choose your school…" : "No schools listed — type yours below") : "Pick your city first"}</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      {city && !schoolId && (
        <div className="field"><label htmlFor="v-other">My school isn&apos;t listed (or I go to school online)</label>
          <input id="v-other" maxLength={120} placeholder="Type your school's name" value={schoolOther} onChange={(e) => setSchoolOther(e.target.value)} />
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn" type="button" onClick={toServices} disabled={busy}>{busy ? "Loading…" : "Continue"}</button>
      <button className="link small" type="button" onClick={() => setStep("start")} style={{ background: "none", border: 0, color: "inherit" }}>Back</button>
    </div>
  );

  if (step === "services") return (
    <div className="body" style={{ gap: 14, maxWidth: 480, margin: "0 auto", width: "100%" }}>
      <Head />
      <div className="steps"><span className="on" /><span className="on" /><span /></div>
      <h1 className="disp h2" style={{ margin: 0 }}>What services would you like in your city?</h1>
      <p className="muted small" style={{ margin: 0 }}>Choose the services you&apos;d like Nearest to bring to your area. Pick as many as you want.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
        {svcs.map((s) => {
          const on = picks.includes(s.name);
          return (
            <button key={s.name} type="button" aria-pressed={on} onClick={() => setPicks(on ? picks.filter((x) => x !== s.name) : [...picks, s.name])}
              style={{ textAlign: "left", borderRadius: 14, padding: "12px 12px", border: `1px solid ${on ? "#ECE8E1" : "#2F2F33"}`, background: on ? "#ECE8E1" : "#0E0E10", color: on ? "#0A0A0A" : "#ECE8E1", cursor: "pointer", display: "flex", flexDirection: "column", gap: 3, font: "inherit" }}>
              <span style={{ fontWeight: 800, fontSize: 14 }}>{on ? "✓ " : ""}{s.name}</span>
              <span style={{ fontSize: 11, opacity: 0.75 }}>{s.fromCents != null ? `From ${money(s.fromCents)}${s.near ? " nearby" : ""}` : "\u00a0"}</span>
            </button>
          );
        })}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn" type="button" onClick={vote} disabled={busy}>{busy ? "Saving…" : "Submit my vote"}</button>
      <button className="link small" type="button" onClick={() => setStep("where")} style={{ background: "none", border: 0, color: "inherit" }}>Back</button>
    </div>
  );

  return (
    <div className="body" style={{ gap: 14, maxWidth: 480, margin: "0 auto", width: "100%" }}>
      <Head />
      <div className="steps"><span className="on" /><span className="on" /><span className="on" /></div>
      <h1 className="disp h1" style={{ textAlign: "center", margin: 0 }}>Thank you for your vote!</h1>
      <p className="muted" style={{ textAlign: "center", margin: 0 }}>You&apos;ve helped Nearest identify the services students want in your city.</p>
      {(poster || gift || gold) && !saved ? (
        <div className="lightbox" style={{ gap: 12 }}>
          {err && <p className="err" role="alert">{err}</p>}
          {note && <span className="small">{note}</span>}
          {gold && cardFill && (
            <>
              <div className="field"><label htmlFor="g-num">Card number (16 digits)</label><input id="g-num" readOnly value={cardFill.number.replace(/(\d{4})(?=\d)/g, "$1 ")} /></div>
              <div className="field"><label htmlFor="g-code">Security code</label><input id="g-code" readOnly value={"•".repeat(cardFill.dots)} style={{ maxWidth: 160, letterSpacing: ".3em" }} aria-label="Security code (filled in from your card)" /></div>
              <span className="small" role="status" style={{ color: "#9FD8B8", fontWeight: 700 }}>✓ Card read — number and code filled in</span>
            </>
          )}
          {signedIn ? <Link className="btn" href="/cards">Go to my account</Link> : <><Link className="btn" href="/sign-up">Create my free account</Link><Link className="btn ghost" href="/sign-in?redirect_url=/cards">I already have an account</Link></>}
        </div>
      ) : online ? <RewardWheel signedIn={signedIn} /> : tap || (friend && !friendVoucher) || saved?.scratch ? <ScratchOff signedIn={signedIn} friend={friend} /> : <div className="lightbox" style={{ gap: 12 }}>
        <span className="b">{friendVoucher ? "Your GRANTED voucher" : "Activate your GRANTED voucher"}</span>
        {!friendVoucher && <span className="small">To activate your voucher and use it on Nearest, enter the 16-digit number and the security code printed on your voucher below, then finish creating your account.</span>}
        {ask ? (
          <>
            <div className="field"><label htmlFor="v-src">Where did you get your card?</label>
              {sources.length > 6 && <input aria-label="Search places" autoComplete="off" placeholder="Search by name or city" value={srcQ} onChange={(e) => setSrcQ(e.target.value)} />}
              <select id="v-src" value={src} onChange={(e) => { setSrc(e.target.value); setSrcText(""); }}>
                <option value="">Choose one…</option>
                <option value="direct">{ask.name} gave it to me directly</option>
                {shownSources.map((o) => <option key={o.id} value={o.id}>{srcLabel(o)}</option>)}
                <option value="other">Other / Not listed</option>
              </select>
            </div>
            {src === "other" && (
              <div className="field"><label htmlFor="v-src-text">Where did you get it? (optional)</label>
                <input id="v-src-text" maxLength={120} value={srcText} onChange={(e) => setSrcText(e.target.value)} />
              </div>
            )}
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn" type="button" onClick={addSource} disabled={busy}>{busy ? "Saving…" : "Continue"}</button>
          </>
        ) : saved ? (
          <div className="card" style={{ gap: 6 }}>
            <span className="b small" style={{ color: "#1F7A3A" }}>{saved.ok}</span>
            {saved.signedIn
              ? <Link className="btn" href="/cards">See my voucher</Link>
              : friendVoucher
                ? <><span className="small">Create your free Nearest account to keep this voucher. It's added to your account as soon as you sign up.</span>
                    <Link className="btn" href="/sign-up">Create my free account</Link><Link className="btn ghost" href="/sign-in?redirect_url=/cards">I already have an account</Link></>
                : <><Link className="btn" href="/sign-up">Finish creating my account</Link><Link className="btn ghost" href="/sign-in?redirect_url=/cards">I already have an account</Link></>}
            {share && <FriendShare share={share} />}
          </div>
        ) : (
          <>
            <TapCardButton onFill={fill} />
            <div className="field"><label htmlFor="v-num">Voucher number (16 digits)</label>
              <input id="v-num" inputMode="numeric" autoComplete="off" placeholder="8877 0000 0000 0000" value={num} onChange={(e) => { setTapKey(null); setNum(e.target.value.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ")); }} />
            </div>
            <div className="field"><label htmlFor="v-code">Security code (3 or 4 digits)</label>
              {tapKey
                ? <input id="v-code" readOnly value={"•".repeat(tapKey.dots)} aria-label="Security code (filled in from your card)" style={{ maxWidth: 160, letterSpacing: ".3em" }} />
                : <input id="v-code" inputMode="numeric" autoComplete="off" placeholder="888" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} style={{ maxWidth: 160 }} />}
            </div>
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn" type="button" onClick={addVoucher} disabled={busy}>{busy ? "Checking…" : signedIn ? "Activate my voucher" : "Add my voucher & create my account"}</button>
            {!signedIn && <span className="xs muted">No voucher with you? You can still <Link className="link" href="/sign-up">create your account</Link> and add it later in Account → Cards &amp; activations.</span>}
          </>
        )}
      </div>}
    </div>
  );
}
