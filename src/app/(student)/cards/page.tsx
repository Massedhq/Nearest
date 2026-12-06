import { RelayBanner } from "@/components/RelayBanner";
import Link from "next/link";
import { requireBrowsingStudent } from "@/lib/student";
import { myCards, cardLabel, cardWorth, validThruLabel, activateDays } from "@/lib/nearest-cards";
import { NearestCardForm } from "@/components/NearestCardForm";
import { GrantedCard } from "@/components/GrantedCard";
import { CardPlacesList } from "@/components/CardPlacesList";
import { FriendShare } from "@/components/FriendShare";
import { myShareLink } from "@/lib/friend-share";
import { TopBar } from "@/components/TopBar";
import { Tabs } from "@/components/Tabs";
import { fmtDate, money } from "@/lib/time";

export const metadata = { title: "Cards & activations" };
export const dynamic = "force-dynamic";

/** Account → Cards & activations: add a Nearest Card so its value is saved on the account (and safe if the card is lost). */
export default async function CardsPage({ searchParams }: { searchParams: Promise<{ welcome?: string; v?: string }> }) {
  const { user, profile, canBook, finishStep } = await requireBrowsingStudent();
  const sp = await searchParams;
  // Voted on /card and then signed in (or created the account): link the vote and activate the voucher they entered.
  const claimed = await (await import("@/lib/vouchers")).claimVote(user.id);
  // Online reward wheel: the held reward becomes this student's own digital GRANTED card.
  const wheel = await (await import("@/lib/reward-wheel")).claimSpin(user.id).catch(() => null);
  const [cards, days, settings] = await Promise.all([myCards(user.id), activateDays(), (await import("@/lib/settings")).getSettings()]);
  // Scratch-off rewards go back to the pool if the account isn't verified in time (Rules & Settings → vouchers.release_unverified_days).
  const keepDays = Number(settings["vouchers.release_unverified_days"] ?? 30) || 30;
  // Share with a friend: same link as on the thank-you screen after the scratch-off (printed card or tap).
  const share = await myShareLink(user.id).catch(() => null);
  const current = cards.filter((x) => x.state !== "used");
  // Free-service gift waiting for a professional (2026-12-01): no professional in the student's school city offers a free service yet.
  const { db } = await import("@/db"); const { sql } = await import("drizzle-orm");
  const freeNear = current.some((x) => x.b.kind === "free") && profile.schoolId
    ? (await db.execute(sql`select 1 from professional_profiles pp join schools sc on sc.city_id = pp.city_id
        where sc.id = ${profile.schoolId} and pp.campaign_choice = 'agreed' and pp.searchable limit 1`)).rows.length > 0
    : true;
  const used = cards.filter((x) => x.state === "used");
  return (
    <div className="scr">
      <TopBar title="Cards & activations" back="/account" />
      <div className="body">
        <RelayBanner userId={user.id} audience="student" />
        {(sp.welcome || claimed.linked) && (
          <div className="card" style={{ gap: 6 }}>
            <span className="b">Welcome to Nearest — your vote is saved.</span>
            <span className="small muted">Thanks for telling us what you want in your city. We&apos;ll let you know when those professionals are here.</span>
          </div>
        )}
        {wheel && <div className={`card small ${wheel.ok ? "" : "warn"}`}><span>{wheel.message}</span></div>}
        {claimed.voucher && <div className={`card small ${claimed.voucher.ok ? "" : "warn"}`}><span>{claimed.voucher.message}</span></div>}
        {sp.v === "no" && !claimed.voucher && <div className="card warn small"><span>We couldn&apos;t activate the voucher you entered. Check the number and code and enter it below.</span></div>}
        <div className="card" style={{ gap: 6 }}>
          <span className="eyebrow">Activate a GRANTED voucher, Golden Card or Nearest Card</span>
          <span className="small">Type the 16-digit number and the security code printed on your Nearest GRANTED Certificate Voucher or GRANTED Golden Card (or the back of an older Nearest Card). Once it&apos;s saved here, losing the paper doesn&apos;t matter — and it&apos;s only used when you choose it for a booking.</span>
          <NearestCardForm back="/cards" />
        </div>
        {!canBook && finishStep && (
          <Link className="card warn small" href={finishStep} style={{ textDecoration: "none", color: "inherit" }}>
            <span><span className="b">Finish verifying to book.</span> Your voucher is saved — you can use it on a booking once you&apos;ve verified your school ID (and, under 18, your parent has approved).</span>
          </Link>
        )}
        {current.length > 0 && <h3 className="eyebrow p">My card</h3>}
        {current.map(({ c, b, state, bookingId }) => (
          <div key={c.id} className="card" style={{ gap: 4 }}>
            {b.channel === "digital" && <GrantedCard label={b.kind === "free" ? "Free service" : `${money(b.amountCents)} off`} kind={b.kind} number={c.number} code={c.code} validThru={validThruLabel(b.validThru)} />}
            <div className="row between"><span className="b">{cardLabel(b.kind, !!b.sharedNumber || b.channel === "digital", b.purpose)} •••• {c.number.slice(-4)}</span><span className={`tag ${state === "ready" ? "ok" : "warn"}`}>{state === "ready" ? "Ready to use" : "Chosen for a booking"}</span></div>
            <span className="small">{b.purpose === "gift" ? "Parent Gift — one eligible free service" : b.purpose === "gold" ? `GRANTED Black Card — ${b.kind === "free" ? "one eligible free service" : `${money(b.amountCents)} off a service`}` : b.purpose === "golden" ? `${b.passLabel ?? "Golden Card"} — ${b.kind === "percent" ? `${cardWorth(b.kind, b.amountCents)} this booking (a new one appears after each booking until the time runs out)` : "one eligible free service"}` : b.purpose === "poster" ? `Poster discount — ${money(b.amountCents)} off` : b.kind === "free" ? "One eligible free service" : `${money(b.amountCents)} off`}</span>
            {b.kind === "free" && !freeNear && <span className="xs b">Waiting for a professional near you — no one in your area offers a free service yet. It stays on your account until one does.</span>}
            <span className="xs muted">Added {c.activatedAt ? fmtDate(c.activatedAt) : ""} • {b.purpose === "golden" ? (b.validThru.getUTCFullYear() >= 2099 ? "no end date" : `good until ${fmtDate(b.validThru)}`) : `card valid thru ${validThruLabel(b.validThru)}`}</span>
            {b.scratch && profile.verificationStatus !== "verified" && c.activatedAt && <span className="xs b">Finish verifying by {fmtDate(new Date(c.activatedAt.getTime() + keepDays * 86400000))} to keep this reward.</span>}
            {bookingId && <Link className="link xs" href={`/bookings/${bookingId}`}>See the booking (you can switch or remove the card there)</Link>}
          </div>
        ))}
        {share && <FriendShare share={share} />}
        {used.length > 0 && <h3 className="eyebrow p">Used cards</h3>}
        {used.map(({ c, b, bookingId, bPaidAt }) => (
          <div key={c.id} className="card" style={{ gap: 4, opacity: 0.7 }}>
            <div className="row between"><span className="b">{cardLabel(b.kind, !!b.sharedNumber || b.channel === "digital", b.purpose)} •••• {c.number.slice(-4)}</span><span className="tag">Used</span></div>
            <span className="small">{b.kind === "free" ? "One eligible free service" : cardWorth(b.kind, b.amountCents)} • used {bPaidAt ? fmtDate(bPaidAt) : ""}</span>
            <span className="xs muted">Each card works once, so this one can&apos;t be used again.</span>
            {bookingId && <Link className="link xs" href={`/bookings/${bookingId}`}>See the booking it paid for</Link>}
          </div>
        ))}
        {cards.length === 0 && <CardPlacesList />}
        <div className="card small" style={{ gap: 6 }}>
          <span className="b">How it works</span>
          <span>• Your card is never used automatically. When you book, choose it under &quot;Use a GRANTED voucher or Nearest Card on this booking?&quot; — or pick it later on the booking before you pay. You can switch or remove it until you pay.</span>
          <span>• One card covers one booking. If the booking costs less than the card, the rest isn&apos;t kept, so save bigger cards for bigger bookings.</span>
          <span>• If that booking expires or is declined before you pay, the card is ready to use again. If you cancel after paying, the card&apos;s part comes back as Nearest credit like the rest of your payment.</span>
          <span>• A free card covers the full price of the professional's eligible free service. The deposit and booking fee are paid separately.</span>
          <span>• Each voucher or card works once. GRANTED vouchers: one discount and one free-service voucher per student. GRANTED Golden Cards: one per student — its value (free services or a percent off every booking) lasts the time printed with it. Older Nearest Cards: one per student.</span>
          <span>• GRANTED vouchers can be activated until the Valid thru date printed on them. Older Nearest Cards must be saved within {days} days of getting them (and before Valid thru). Once saved, it stays until you use it.</span>
          <span>• GRANTED vouchers and Nearest Cards are promotional: no cash value, can&apos;t be sold or exchanged for cash, and can&apos;t be used on Bundle bookings.</span>
          <Link className="link small" href="/credits">See My credits</Link>
        </div>
      </div>
      <Tabs kind="student" active="Account" />
    </div>
  );
}
