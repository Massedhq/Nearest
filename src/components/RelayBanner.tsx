import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { CARD_NAME, myRelay, passSuggestions, type Audience } from "@/lib/relay";
import { PRO_PASS_TIPS, STUDENT_PASS_TIPS } from "@/lib/relay-copy";
import { linkRelayCard, passRelayCard, releaseRelayCard } from "@/app/relay-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;

/**
 * Gold / Platinum relay box (2026-12-03, owner) — top of the student's Account + Cards and the pro's Home.
 * Shows "Ready for a Gold/Platinum Card" (or what's left), the store-employee release (pickup + secret number), the
 * pass-code box for someone handed the card, and — for the holder — "Pass the card" with the deadline and who to pass it to.
 * Hidden when no relay is running for this audience and the person has never had a card.
 */
export async function RelayBanner({ userId, audience }: { userId: string; audience: Audience }) {
  const live = (await db.execute(sql`select 1 from pass_campaigns where kind = ${audience === "student" ? "gold" : "platinum"} and status = 'active' limit 1`)).rows.length > 0;
  const r = await myRelay(userId, audience);
  if (!live && !r.hold) return null;
  const name = CARD_NAME[audience];
  const h = r.hold;
  const reward = audience === "student" ? "free-service voucher" : "guaranteed spot";

  if (h?.status === "holding") {
    const sugg = audience === "pro" ? await passSuggestions(userId) : null;
    return (
      <section className="card" style={{ gap: 10, border: "1.5px solid #E3C58A" }}>
        <span className="eyebrow">{h.label} · you have the card</span>
        <b className="disp h3" style={{ margin: 0 }}>Pass the card</b>
        <span className="small">Give the card and your pass code to the next {audience === "student" ? "student" : "professional"}{h.deadline ? <> by <b>{when(h.deadline)}</b></> : null}. They must enter your code and fully register and verify — your {reward} {r.hold?.reward === "activated" ? "is confirmed" : "is secured"} once they do. Help them finish quickly.</span>
        {h.passCode
          ? <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}><span className="disp" style={{ fontSize: 30, letterSpacing: 4 }}>{h.passCode}</span><CopyText text={`I'm passing you a Nearest ${name}. Create your account at usenearest.com${audience === "pro" ? "/pro" : ""}, finish verifying, then enter my pass code ${h.passCode} on your ${audience === "student" ? "Cards page" : "Home page"}.`} label="Copy message" /></div>
          : <ActionForm action={passRelayCard} submitLabel="Pass the card" buttonClass="btn"><input type="hidden" name="x" value="1" /></ActionForm>}
        {h.nextLinked && <div className="card ok small">They entered your code. As soon as they finish registering and verifying, your {reward} is confirmed.</div>}
        {audience === "student" && h.reward === "pending" && <span className="xs muted">Your free-service voucher is pending until then. If the card isn&apos;t passed in time, it runs out.</span>}
        {sugg && (
          <details open={sugg.mineFull}><summary className="link small">Who can I give it to?</summary>
            {sugg.mineFull && <p className="p small"><b>Congratulations — you took the last spot for {sugg.mine} in {sugg.city}.</b> No more {sugg.mine} professionals can be accepted there, so pass the card to someone in one of these services instead:</p>}
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>{sugg.open.map((o) => <span key={o.name} className="chip">{o.name} · {o.left} open</span>)}</div>
            <span className="xs muted">Spots in {sugg.city}. A Platinum Card can never go past {sugg.max} in a city and service.</span>
          </details>
        )}
        <details><summary className="link small">Don&apos;t know anyone? Ideas</summary>
          <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18 }}>{(audience === "student" ? STUDENT_PASS_TIPS : PRO_PASS_TIPS).map((t) => <li key={t}>{t}</li>)}</ul>
        </details>
      </section>
    );
  }
  if (h?.status === "linked") {
    return (
      <section className="card" style={{ gap: 8, border: "1.5px solid #E3C58A" }}>
        <span className="eyebrow">{h.label}</span>
        <b>Finish registering to claim your {name}</b>
        <span className="small">Complete your registration and verification{h.verifyBy ? <> by <b>{when(h.verifyBy)}</b></> : null}. {audience === "pro" ? "Your guaranteed spot is held for you while you finish." : ""}</span>
        {!r.ready.ready && r.ready.href && <Link className="btn sm" style={{ width: "auto", alignSelf: "flex-start" }} href={r.ready.href}>{r.ready.missing}</Link>}
      </section>
    );
  }
  if (h && (h.status === "confirmed" || h.status === "last")) {
    return <div className="card small" style={{ gap: 4 }}><b>{h.label} — {h.status === "last" ? "you took the last gift" : "passed on"}</b><span className="muted">Your {reward} is confirmed. Thank you for keeping the relay going.</span></div>;
  }

  // No card yet: ready badge, store-employee release, or a pass code from whoever handed it over.
  return (
    <section className="card" style={{ gap: 10 }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
        <span className="eyebrow">GRANTED {audience === "student" ? "Gold" : "Platinum"}</span>
        {r.ready.ready ? <span className="tag ok">Ready for a {name}</span> : <span className="tag warn">Not ready yet</span>}
      </div>
      {!r.ready.ready && <span className="small">{audience === "student" ? `To receive a ${name} you must be fully registered and verified.` : `Your account is set up to receive a ${name}. After you get it, finish your full profile and ID check to complete the claim.`} {r.ready.href && <Link className="link" href={r.ready.href}>{r.ready.missing}</Link>}</span>}
      {(r.ready.ready || audience === "pro") && r.pickups.length > 0 && (
        <details><summary className="link small">Store employee: release a {name}</summary>
          <ActionForm action={releaseRelayCard} submitLabel="Verified — release the card">
            <F label="Where is the card being handed out?"><select name="pickup" required defaultValue=""><option value="" disabled>Choose</option>{r.pickups.map((p) => <option key={p.id} value={p.id}>{p.name}{p.city ? ` — ${p.city}` : ""}{p.label ? ` (${p.label})` : ""}</option>)}</select></F>
            <F label="Secret number"><input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} required /></F>
            <span className="xs muted">Employees: check that this screen says &ldquo;Ready for a {name}&rdquo;, then type your location&apos;s secret number.</span>
          </ActionForm>
        </details>
      )}
      <details><summary className="link small">Someone handed you the card? Enter their pass code</summary>
        <ActionForm action={linkRelayCard} submitLabel="Link the card">
          <F label="6-digit pass code"><input name="code" inputMode="numeric" maxLength={7} required placeholder="123456" /></F>
        </ActionForm>
      </details>
    </section>
  );
}
