import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { RelayHere } from "@/components/RelayHere";
import { CARD_NAME, myRelay, passSuggestions, relayContext, type Audience } from "@/lib/relay";
import { PRO_PASS_TIPS, STUDENT_PASS_TIPS } from "@/lib/relay-copy";
import { answerRelay, passRelayCard, releaseRelayCard } from "@/app/relay-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const GOLD = { gap: 10, border: "1.5px solid #E3C58A" } as const;

/** Claims used / left on this card, with a bar (STEP 14 — the card's own limit, never a fixed 10). */
export function ClaimsLeft({ total, claimed }: { total: number; claimed: number }) {
  const left = Math.max(0, total - claimed);
  const pct = total ? Math.min(100, Math.round((claimed / total) * 100)) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "#0E0E10", borderRadius: 12, padding: 10 }}>
      <div className="row between small"><b>{claimed} of {total} claims used</b><span style={{ color: "#E3C58A", fontWeight: 700 }}>{left} left</span></div>
      <div style={{ height: 8, borderRadius: 99, background: "#2A2A2E", overflow: "hidden" }} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={claimed}>
        <div style={{ width: `${pct}%`, height: "100%", background: "#E3C58A", borderRadius: 99 }} />
      </div>
    </div>
  );
}

const Done = ({ text }: { text: string }) => <div className="card small" style={{ gap: 3, borderColor: "#2E5A43" }}><b style={{ color: "#9FD8B8", letterSpacing: ".04em" }}>ALL CLAIMS COMPLETED</b><span>{text}</span></div>;

/**
 * Black Card relay box (2026-12-03, owner; was "Gold") — top of the student's Account + Cards. Platinum (pros) was removed
 * from the campaign 2026-12-05, so the pro Home no longer shows it.
 * In order of what the person needs: the holder's Approve request → holding the card (Pass the card, claims left,
 * backup code) → a scan waiting for approval / finishing registration → done. With no card yet, the card they scanned
 * (cookie) decides: waiting at a store → the employee releases it here; being passed → share location.
 */
export async function RelayBanner({ userId, audience }: { userId: string; audience: Audience }) {
  const live = (await db.execute(sql`select 1 from pass_campaigns where kind = ${audience === "student" ? "gold" : "platinum"} and status = 'active' limit 1`)).rows.length > 0;
  const r = await myRelay(userId, audience);
  const ctx = r.hold ? null : await relayContext(userId, audience);
  if (!live && !r.hold && !ctx) return null;
  // A Golden Card looks and reads exactly like a Black Card until it's on the student's account (owner, 2026-12-20):
  // the name, label and claims only show as Golden once the claim is done (status confirmed/last).
  const isGold = (ctx?.label ?? r.hold?.label ?? "").startsWith("GOLD ");
  const revealed = isGold && !!r.hold && (r.hold.status === "confirmed" || r.hold.status === "last");
  const hidden = isGold && !revealed;
  const name = revealed ? "Golden Card" : CARD_NAME[audience];
  const next = audience === "student" ? "student" : "professional";
  const reward = audience === "student" ? (revealed ? "Golden Card reward" : "Black Card reward") : "guaranteed spot";
  const h = r.hold;

  if (h?.status === "holding") {
    const left = Math.max(0, h.total - h.claimed);
    const sugg = audience === "pro" ? await passSuggestions(userId) : null;
    if (h.approve) {
      return (
        <section className="card" style={GOLD}>
          <span className="eyebrow">{h.label}</span>
          <b className="disp h3" style={{ margin: 0 }}>{h.approve.name} wants to claim your card</b>
          <span className="small">{h.approve.name} scanned {h.label}{h.approve.city ? ` near ${h.approve.city}` : ""}. Is this the person you&apos;re passing it to?</span>
          <ActionForm action={answerRelay} submitLabel="Yes, approve"><input type="hidden" name="hold" value={h.approve.id} /><input type="hidden" name="yes" value="1" /></ActionForm>
          <ActionForm action={answerRelay} submitLabel="That's not them" buttonClass="btn ghost"><input type="hidden" name="hold" value={h.approve.id} /><input type="hidden" name="yes" value="0" /></ActionForm>
        </section>
      );
    }
    return (
      <section className="card" style={GOLD}>
        <span className="eyebrow">{h.passCode ? "Ready to pass" : `${h.label} · you have the card`}</span>
        <b className="disp h3" style={{ margin: 0 }}>{h.passCode ? h.label : "Pass the card"}</b>
        {h.passCode
          ? <span className="small">Have the next {next} tap the card with their phone. They vote, sign up and verify, then you tap Approve.</span>
          : <span className="small">Your {reward} is {h.reward === "activated" ? "confirmed" : "pending"} — it&apos;s secured once the next {next} finishes signing up.{h.deadline ? <> Pass it by <b>{when(h.deadline)}</b>.</> : null}</span>}
        <ClaimsLeft total={h.total} claimed={h.claimed} />
        {left === 1
          ? <div className="card small" style={{ gap: 3, borderColor: "#E3C58A" }}><b style={{ color: "#E3C58A", letterSpacing: ".04em" }}>FINAL CLAIM AVAILABLE</b><span>The next eligible {next} will be the last person to claim this card.</span></div>
          : <span className="small">Tell them: <b>&ldquo;{left} claims are left on this card.&rdquo;</b></span>}
        {h.passCode ? (
          <>
            <span className="xs muted" style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>Scan not working? Give them this code</span>
            <span className="disp" style={{ fontSize: 32, letterSpacing: 5, whiteSpace: "nowrap" }}>{h.passCode.replace(/(\d{3})(\d{3})/, "$1 $2")}</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <CopyText text={h.passCode} label="Copy code" />
              <a className="btn ghost sm" style={{ width: "auto" }} href={`sms:?&body=${encodeURIComponent(`Here's my Nearest ${name} code: ${h.passCode}. Type it on your ${audience === "student" ? "Cards page" : "Home page"} at usenearest.com.`)}`}>Text it</a>
            </div>
            {h.deadline && <span className="xs muted">The code works once. Pass the card by {when(h.deadline)}.</span>}
            {h.nextLinked && <div className="card ok small">Approved. As soon as they finish signing up and verifying, your {reward} is confirmed.</div>}
          </>
        ) : <ActionForm action={passRelayCard} submitLabel="Pass the card" buttonClass="btn"><input type="hidden" name="x" value="1" /></ActionForm>}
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
      <section className="card" style={GOLD}>
        <span className="eyebrow">{hidden ? "GRANTED Black Card" : h.label}</span>
        {h.waitingApproval
          ? <><b>Waiting for the card holder to approve</b><span className="small">They got a message on their phone. Ask them to open Nearest and tap &ldquo;Yes, approve&rdquo;.</span></>
          : <><b>Finish registering to claim your {name}</b>
              <span className="small">Complete your registration and verification{h.verifyBy ? <> by <b>{when(h.verifyBy)}</b></> : null}. {audience === "pro" ? "Your guaranteed spot is held for you while you finish." : ""}</span>
              {!r.ready.ready && r.ready.href && <Link className="btn sm" style={{ width: "auto", alignSelf: "flex-start" }} href={r.ready.href}>{r.ready.missing}</Link>}</>}
        {!hidden && <ClaimsLeft total={h.total} claimed={h.claimed} />}
      </section>
    );
  }
  if (h && (h.status === "confirmed" || h.status === "last")) {
    const over = h.total > 0 && h.claimed >= h.total;
    return (
      <section className="card small" style={{ gap: 6 }}>
        <b>{h.label} — {h.status === "last" ? "you took the last claim" : "passed on"}</b>
        <span className="muted">Your {reward} is confirmed. Thank you for keeping the relay going.</span>
        {over && <Done text="This card has finished its journey." />}
      </section>
    );
  }

  // The card they scanned is waiting at a store: the employee releases it right here.
  if (ctx?.mode === "release") {
    return (
      <section className="card" style={GOLD}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
          <span className="eyebrow">Nearest GRANTED</span>
          {r.ready.ready || audience === "pro" ? <span className="tag ok">Ready for Card</span> : <span className="tag warn">Not ready yet</span>}
        </div>
        {/* The release screen never names the card (Black or Golden) — the store just sees "Ready for Card" (owner, 2026-12-06). */}
        <b className="disp h3" style={{ margin: 0 }}>Your card is waiting</b>
        <span className="small">Waiting at <b>{ctx.pickup}</b>{ctx.city ? ` · ${ctx.city}` : ""}</span>
        {/* No claims count here: a Golden Card (1 claim) would stand out from a Black Card (owner, 2026-12-20). */}
        {r.ready.ready || audience === "pro" ? (
          <ActionForm action={releaseRelayCard} submitLabel="Verified — release the card">
            <input type="hidden" name="pickup" value={ctx.pickupId} />
            <b className="small">Store employee: release the card</b>
            <F label="Secret number"><input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} required /></F>
            <span className="xs muted">Employees: check that this screen says &ldquo;Ready for Card&rdquo;, type your store&apos;s secret number, then hand over the card.</span>
          </ActionForm>
        ) : <Link className="btn" href={r.ready.href ?? "/verify"}>{r.ready.missing ?? "Verify you're a student"}</Link>}
      </section>
    );
  }
  // The card they scanned is being passed to them.
  if (ctx?.mode === "incoming") {
    return (
      <section className="card" style={GOLD}>
        <span className="eyebrow">{ctx.label} is being passed to you</span>
        <ClaimsLeft total={ctx.total} claimed={ctx.claimed} />
        {audience === "student" && !r.ready.ready
          ? <><span className="small">Verify you&apos;re a student to claim it.</span><Link className="btn" href={r.ready.href ?? "/verify"}>{r.ready.missing ?? "Verify you're a student"}</Link></>
          : <><b>Claim {ctx.label}</b><span className="small">Share your location, then {ctx.holder} taps Approve on their phone.</span><RelayHere mode="scan" label={ctx.label} /></>}
        <details><summary className="link small">Got a 6-digit code instead?</summary><RelayHere mode="code" label={ctx.label} /></details>
      </section>
    );
  }

  // No card yet.
  return (
    <section className="card" style={{ gap: 10 }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
        <span className="eyebrow">GRANTED {audience === "student" ? "Black Card" : "Platinum"}</span>
        {r.ready.ready ? <span className="tag ok">Ready for Card</span> : <span className="tag warn">Not ready yet</span>}
      </div>
      <span className="small">Find a {name} waiting at a store near you on <Link className="link" href="/live">Nearest LIVE</Link>, then scan the store&apos;s Nearest QR when you get there.{!r.ready.ready && r.ready.href ? <> First, <Link className="link" href={r.ready.href}>{(r.ready.missing ?? "").replace(/\.$/, "").toLowerCase()}</Link>.</> : null}</span>
      <details><summary className="link small">Someone handed you the card? Enter their code</summary>
        <RelayHere mode="code" label={`the ${name}`} />
      </details>
    </section>
  );
}
