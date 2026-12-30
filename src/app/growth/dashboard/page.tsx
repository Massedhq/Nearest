import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { desc, eq, and, ne, sql } from "drizzle-orm";
import { SignOutButton } from "@clerk/nextjs";
import { db, growthNotices, growthCommissions, growthPayouts, growthSignatures, growthDocs, growthMaterials } from "@/db";
import { requirePartner } from "@/lib/growth/session";
import { getRules, docsToSign, currentDocs, linksFor, linksOn } from "@/lib/growth/core";
import { balances, referralRows, networkStats, monthly, eligibility } from "@/lib/growth/engine";
import { LEVEL_NAME, FOCUS_LABEL, STATUS_LABEL, COMMISSION_STATUS, PAYOUT_STATUS, usd, partnerNo } from "@/lib/growth/rules";
import { bookingCode } from "@/lib/bookings";
import { CopyShare } from "@/components/growth/CopyShare";
import { SignAgreementsForm } from "@/components/growth/SignAgreementsForm";
import { AddendumForm } from "@/components/growth/AddendumForm";
import { ProfileForm, PhotoChange, PhotoConsentForm, LeaveForm } from "@/components/growth/ProfileForms";
import { setFocus, markNoticesRead, startGrowthPayouts } from "@/app/growth/actions";

export const dynamic = "force-dynamic";

const TZ = "America/Chicago";
const day = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : "—");
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: TZ });
const TABS: [string, string][] = [["overview", "Overview"], ["network", "Network"], ["links", "Links"], ["growth", "Growth"], ["earnings", "Earnings"], ["payouts", "Payouts"], ["agreements", "Agreements"], ["profile", "Profile"]];

function nextPayoutDate(dayOfMonth: number) {
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: TZ });
  const [y, m, d] = today.split("-").map(Number);
  const t = d < dayOfMonth ? new Date(Date.UTC(y, m - 1, dayOfMonth, 18)) : new Date(Date.UTC(y, m, dayOfMonth, 18));
  return day(t);
}

/** The partner's own dashboard. Partners only ever see their own records — counts and booking numbers, never people. */
export default async function GrowthDashboard({ searchParams }: { searchParams: Promise<{ tab?: string; st?: string; welcome?: string; stripe?: string; payout?: string }> }) {
  const { partner: p } = await requirePartner();
  const sp = await searchParams;
  const rules = await getRules();
  const need = ["approved", "active"].includes(p.status) ? await docsToSign(p.id) : [];
  const live = await linksOn(p);
  const open = ["active", "suspended", "terminated"].includes(p.status) || p.status === "approved";
  let tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : p.status === "approved" ? "agreements" : "overview";
  if (!open && !["overview", "profile"].includes(tab)) tab = "overview";
  const tabs = open ? TABS : TABS.filter(([k]) => k === "overview" || k === "profile");

  if (p.stripeAccountId && sp.stripe === "return") { const { stripe } = await import("@/lib/stripe"); const { saveGrowthAccount } = await import("@/lib/growth/engine"); try { await saveGrowthAccount(await stripe().accounts.retrieve(p.stripeAccountId)); } catch (e) { console.error(e); } }

  const [bal, refs, notices] = await Promise.all([
    balances(p.id), referralRows(p.id),
    db.select().from(growthNotices).where(eq(growthNotices.partnerId, p.id)).orderBy(desc(growthNotices.createdAt)).limit(12),
  ]);
  const net = networkStats(refs);
  const unread = notices.filter((n) => !n.readAt).length;

  return (
    <div className="scr ws gp wide">
      <div className="top">
        <Image src="/brand/nearest-wordmark-dark.png" alt="Nearest" width={110} height={62} style={{ height: 32, width: "auto" }} />
        <span className="sp" style={{ flex: 1 }} />
        <span className="tag">{partnerNo(p.number)}</span>
      </div>
      <div className="body" style={{ gap: 16 }}>
        <div className="row" style={{ gap: 12, alignItems: "center" }}>
          {p.photoUrl ? <img src={`/api/growth/photo/${p.id}`} alt="" className="avatar-ph" /> : <span className="avatar-ph" />}
          <div className="col grow" style={{ gap: 2 }}>
            <b className="disp h3" style={{ margin: 0 }}>{p.displayName}</b>
            <span className="xs muted">{LEVEL_NAME[p.level]} · {p.activatedAt ? `since ${day(p.activatedAt)}` : STATUS_LABEL[p.status]}</span>
          </div>
        </div>
        <nav className="gtabs" aria-label="Dashboard">
          {tabs.map(([k, l]) => <Link key={k} href={`/growth/dashboard?tab=${k}`} aria-current={tab === k ? "page" : undefined}>{l}{k === "overview" && unread ? ` (${unread})` : ""}{k === "agreements" && need.length ? " •" : ""}</Link>)}
        </nav>
        {sp.welcome && p.status === "pending" && <div className="card ok small"><span>Your account was created. Nearest reviews every new partner — you&apos;ll get an email when you&apos;re approved.</span></div>}
        {p.status === "approved" && need.length > 0 && tab !== "agreements" && <div className="card warn small"><span><b>You&apos;re approved.</b> Sign your agreements to turn on your links. <Link className="link" href="/growth/dashboard?tab=agreements">Sign now</Link></span></div>}
        {p.status === "active" && need.length > 0 && tab !== "agreements" && <div className="card warn small"><span><b>An agreement was updated.</b> Your links are paused until you review and sign it. <Link className="link" href="/growth/dashboard?tab=agreements">Review it</Link></span></div>}
        {p.status === "suspended" && <div className="card bad small"><span>Your partnership is suspended{p.statusNote ? `: ${p.statusNote}` : ""}. Your links are off and payouts are on hold while Nearest reviews it.</span></div>}
        {p.status === "terminated" && <div className="card bad small"><span>Your partnership has ended{p.statusNote ? ` (${p.statusNote})` : ""}. Your links no longer credit new accounts.</span></div>}

        {tab === "overview" && <Overview />}
        {tab === "network" && <Network />}
        {tab === "links" && <Links />}
        {tab === "growth" && <Growth />}
        {tab === "earnings" && <Earnings />}
        {tab === "payouts" && <Payouts />}
        {tab === "agreements" && <Agreements />}
        {tab === "profile" && <Profile />}

        <Link className="link small" href="/growth/guide" style={{ alignSelf: "center" }}>How it works</Link>
        <SignOutButton redirectUrl="/growth/login"><button className="btn ghost sm" type="button" style={{ width: "auto", alignSelf: "center" }}>Sign out</button></SignOutButton>
      </div>
    </div>
  );

  function Overview() {
    if (p.status === "pending" || p.status === "waitlisted" || p.status === "declined") {
      return (
        <div className="card" style={{ gap: 8 }}>
          <b>{STATUS_LABEL[p.status]}</b>
          <span className="small muted">{p.status === "pending" ? "Nearest reviews every new Growth Partner. You'll get an email as soon as you're approved." : p.status === "waitlisted" ? (p.statusNote ?? "Every founding spot is taken right now.") + " We'll email you if a spot opens." : "Nearest couldn't approve your account" + (p.statusNote ? `: ${p.statusNote}` : ".")}</span>
          <span className="xs muted">Recruitment focus: {FOCUS_LABEL[p.focus]}. You can change it under Profile.</span>
        </div>
      );
    }
    return (
      <>
        <div className="card pearl" style={{ gap: 2 }}>
          <span className="xs muted b">AVAILABLE FOR PAYOUT</span>
          <span className="disp" style={{ fontSize: 40 }}>{usd(bal.available)}</span>
          <span className="xs muted">{rules.payoutsOn ? `Next payout ${nextPayoutDate(rules.payoutDay)} · minimum ${usd(rules.minPayoutCents)}` : "Payouts are being set up. Your earnings are safe and will be paid once they start."}</span>
        </div>
        <div className="kpis">
          <div className="card"><span className="xs muted">This month</span><span className="v">{usd(bal.month)}</span></div>
          <div className="card"><span className="xs muted">Pending</span><span className="v">{usd(bal.pending + bal.held)}</span></div>
          <div className="card"><span className="xs muted">Paid so far</span><span className="v">{usd(bal.paid)}</span></div>
          <div className="card"><span className="xs muted">Lifetime</span><span className="v">{usd(bal.lifetime)}</span></div>
        </div>
        <div className="card" style={{ gap: 4 }}>
          <div className="row between"><b className="small">Professionals you brought</b><b className="small">{net.pro.total}</b></div>
          <span className="xs muted">{net.pro.verified} verified · {net.pro.activated} live · {net.pro.bookings} completed bookings · {usd(net.pro.earned)}</span>
        </div>
        <div className="card" style={{ gap: 4 }}>
          <div className="row between"><b className="small">Customers you brought</b><b className="small">{net.customer.total}</b></div>
          <span className="xs muted">{net.customer.verified} verified · {net.customer.booked} booked · {net.customer.bookings} completed bookings · {usd(net.customer.earned)}</span>
        </div>
        <div className="card" style={{ gap: 6 }}>
          <div className="row between"><b className="small">Updates</b>{unread > 0 && <form action={markNoticesRead}><button className="link small">Mark all read</button></form>}</div>
          {notices.length === 0 && <span className="small muted">Nothing yet.</span>}
          {notices.map((n) => (
            <Link key={n.id} href={n.href ?? "/growth/dashboard"} className="gline" style={{ textDecoration: "none" }}>
              <span className="small">{!n.readAt && <b>• </b>}{n.title}<br /><span className="xs muted">{n.body.split("\n")[0]}</span></span>
              <span className="xs muted" style={{ whiteSpace: "nowrap" }}>{day(n.createdAt)}</span>
            </Link>
          ))}
        </div>
      </>
    );
  }

  function Network() {
    return (
      <>
        <div className="card" style={{ gap: 6 }}>
          <b>Professional network</b>
          {([["Referred professionals", net.pro.total], ["Verified", net.pro.verified], ["Activated (live)", net.pro.activated], ["Completed bookings", net.pro.bookings], ["Professional-side earnings", usd(net.pro.earned)], ["Earning now", net.pro.earning], ["Waiting for a first booking", net.pro.notStarted]] as [string, string | number][]).map(([k, v]) => <div key={k} className="gline small"><span>{k}</span><b>{v}</b></div>)}
        </div>
        <div className="card" style={{ gap: 6 }}>
          <b>Customer network</b>
          {([["Referred students", net.customer.students], ...(rules.publicCustomers ? [["Referred public customers", net.customer.publicCustomers]] : []), ["Verified", net.customer.verified], ["Completed a first booking", net.customer.booked], ["Completed customer bookings", net.customer.bookings], ["Customer-side earnings", usd(net.customer.earned)], ["Earning now", net.customer.earning]] as [string, string | number][]).map(([k, v]) => <div key={k} className="gline small"><span>{k}</span><b>{v}</b></div>)}
        </div>
        <div className="card small" style={{ gap: 4 }}>
          <b>Commission eligibility</b>
          <span className="muted">Each referred account earns for {rules.months} months from its first completed paid booking.{net.nextEnding ? ` The next one finishes earning on ${day(net.nextEnding)}.` : ""}</span>
          <span className="xs muted">For privacy, you see counts only — never names, contact details or school information.</span>
        </div>
      </>
    );
  }

  async function Links() {
    if (!p.code || !live) {
      return <div className="card warn small"><span>{p.status === "active" && need.length ? "Your links are paused until you sign the updated agreement." : p.status === "approved" ? "Sign your agreements to turn on your links." : "Your links are off while your partnership isn't active."}</span></div>;
    }
    const l = await linksFor(p.code);
    const svg = async (s: string) => QRCode.toString(s, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    const mats = await db.select().from(growthMaterials).where(eq(growthMaterials.active, true)).orderBy(desc(growthMaterials.createdAt));
    const items: { k: "p" | "c" | "i"; t: string; note: string; text: string }[] = [
      { k: "p", t: "Professional link", note: "Opens professional sign-up. You earn when they complete paid bookings.", text: "Grow your beauty business with Nearest — join here:" },
      { k: "c", t: "Customer link", note: rules.publicCustomers ? "Opens student sign-up (customers 18+ can join too)." : "Opens student sign-up.", text: "Book student-priced beauty services on Nearest:" },
      { k: "i", t: "Invite a partner", note: "Invite someone to apply as a Growth Partner. No commission is paid for recruiting partners.", text: "Apply to be a Nearest Growth Partner:" },
    ];
    return (
      <>
        {await Promise.all(items.map(async (it) => (
          <div key={it.k} className="card" style={{ gap: 10 }}>
            <b className="small">{it.t}</b>
            <div className="row" style={{ gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div className="qrimg" dangerouslySetInnerHTML={{ __html: await svg(l[it.k]) }} />
              <div className="col grow" style={{ gap: 8, minWidth: 200 }}>
                <span className="small" style={{ overflowWrap: "anywhere" }}>{l[it.k]}</span>
                <CopyShare link={l[it.k]} text={it.text} qrHref={`/api/growth/qr?kind=${it.k}`} />
                <span className="xs muted">{it.note}</span>
              </div>
            </div>
          </div>
        )))}
        <div className="card" style={{ gap: 6 }}>
          <b className="small">Approved marketing materials</b>
          {mats.length === 0 && <span className="small muted">Nearest will add flyers and graphics here.</span>}
          {mats.map((m) => <div key={m.id} className="gline small"><span><b>{m.title}</b>{m.description ? <><br /><span className="xs muted">{m.description}</span></> : null}</span><a className="btn ghost sm" style={{ width: "auto" }} href={m.fileUrl} target="_blank" rel="noreferrer" download>Download</a></div>)}
          <span className="xs muted">Always disclose that you earn a commission (for example &quot;#ad&quot; or &quot;#NearestPartner&quot;).</span>
        </div>
      </>
    );
  }

  async function Growth() {
    const e = eligibility(p, refs, rules);
    const months = monthly(refs, 12);
    const addDoc = p.pendingLevel ? (await currentDocs()).find((d) => d.key === `level${p.pendingLevel}`) : null;
    return (
      <>
        <div className="card" style={{ gap: 6 }}>
          <span className="xs muted b">CURRENT LEVEL</span>
          <b className="disp h3" style={{ margin: 0 }}>{LEVEL_NAME[p.level]}</b>
          <span className="small muted">New referrals earn {usd(rules.rates[p.level - 1])} per side. {e.monthsDone} completed month{e.monthsDone === 1 ? "" : "s"} as a partner.</span>
        </div>
        {p.pendingLevel && addDoc && <div className="card ok"><AddendumForm title={addDoc.title} body={addDoc.body} legalName={`${p.legalFirst} ${p.legalLast}`} /></div>}
        {e.next && e.need && !p.pendingLevel && (
          <div className="card" style={{ gap: 8 }}>
            <b className="small">Toward {LEVEL_NAME[e.next]} ({usd(rules.rates[e.next - 1])} per side)</b>
            <span className="xs muted">{e.need.minMonths} months as a partner, then {e.need.streak} months in a row with {e.need.verified} verified referrals — at least {e.need.booked} of them completing a first paid booking. Nearest approves every promotion{e.next === 3 ? " after a profitability review" : ""}.</span>
            <div className="gbar"><i style={{ width: `${Math.min(100, (months[0].verified / Math.max(1, e.need.verified)) * 100)}%` }} /></div>
            <span className="xs muted">This month: {months[0].verified} of {e.need.verified} verified · {months[0].booked} of {e.need.booked} first bookings · streak {e.streak} of {e.need.streak}</span>
            {e.eligible ? <span className="tag ok" style={{ alignSelf: "flex-start" }}>You qualify — Nearest is reviewing</span> : <span className="small">Still needed: {e.remaining.join(" · ")}</span>}
          </div>
        )}
        {p.level >= 3 && <div className="card small"><span>You&apos;re at the highest level.</span></div>}
        <div className="card" style={{ gap: 4 }}>
          <b className="small">Month by month</b>
          <div className="gline xs muted"><span>Month</span><span>Signed up · verified · booked</span></div>
          {months.map((m) => <div key={m.month} className="gline small"><span>{monthName(m.month)}</span><span>{m.total} · {m.verified} · {m.booked}</span></div>)}
        </div>
      </>
    );
  }

  async function Earnings() {
    const st = ["pending", "available", "paid", "reversed"].includes(sp.st ?? "") ? sp.st! : null;
    const list = await db.select().from(growthCommissions).where(and(eq(growthCommissions.partnerId, p.id), ne(growthCommissions.amountCents, 0), st ? (st === "pending" ? sql`${growthCommissions.status} in ('pending','held')` : eq(growthCommissions.status, st)) : undefined)).orderBy(desc(growthCommissions.earnedAt)).limit(200);
    const months = (await db.execute(sql`select distinct to_char(earned_at at time zone ${TZ}, 'YYYY-MM') as m from growth_commissions where partner_id = ${p.id} and amount_cents <> 0 order by m desc limit 24`)).rows as { m: string }[];
    return (
      <>
        <div className="row between" style={{ alignItems: "center" }}><b className="disp h3" style={{ margin: 0 }}>Earnings</b><a className="btn ghost sm" style={{ width: "auto" }} href="/api/growth/transactions">Download CSV</a></div>
        <div className="row" style={{ gap: 6 }}>
          {[["", "All"], ["pending", "Pending"], ["available", "Available"], ["paid", "Paid"], ["reversed", "Reversed"]].map(([k, l]) => <Link key={k} className={(st ?? "") === k ? "chip on" : "chip"} href={`/growth/dashboard?tab=earnings${k ? `&st=${k}` : ""}`}>{l}</Link>)}
        </div>
        <div className="card" style={{ gap: 0 }}>
          {list.length === 0 && <span className="small muted">No commissions yet. You earn when people you brought complete paid bookings.</span>}
          {list.map((c) => (
            <div key={c.id} className="gline">
              <span className="small"><b>{c.bookingNumber ? bookingCode(c.bookingNumber) : c.kind === "adjustment" ? "Adjustment" : "—"}</b><br /><span className="xs muted">{c.side === "pro" ? "Professional side" : c.side === "customer" ? "Customer side" : "Adjustment"} · {day(c.earnedAt)}{c.reason && c.status === "reversed" ? ` · ${c.reason}` : ""}</span></span>
              <span className="small" style={{ textAlign: "right" }}><b>{usd(c.amountCents)}</b><br /><span className="xs muted">{c.kind === "reversal" ? "Taken back" : COMMISSION_STATUS[c.status]}{c.status === "pending" ? ` · ${day(c.availableAt)}` : ""}</span></span>
            </div>
          ))}
        </div>
        <div className="card" style={{ gap: 4 }}>
          <b className="small">Monthly statements</b>
          {months.length === 0 && <span className="small muted">Your first statement appears after your first commission.</span>}
          {months.map((m) => <div key={m.m} className="gline small"><span>{monthName(m.m)}</span><a className="link small" href={`/api/growth/statement?month=${m.m}`}>PDF</a></div>)}
        </div>
        <p className="xs muted">Only booking numbers and amounts are shown — never the customer or professional.</p>
      </>
    );
  }

  async function Payouts() {
    const list = await db.select().from(growthPayouts).where(eq(growthPayouts.partnerId, p.id)).orderBy(desc(growthPayouts.createdAt)).limit(36);
    const verify = !p.stripeAccountId ? "Not connected" : p.payoutsEnabled ? (p.payoutDue ? "Verified — Stripe needs a little more information" : "Verified") : "Waiting for Stripe verification";
    return (
      <>
        {sp.payout === "error" && <div className="card bad small"><span>Stripe couldn&apos;t open right now. Try again in a minute.</span></div>}
        {!rules.payoutsOn && <div className="card warn small"><span>Payouts haven&apos;t started yet — Nearest is finishing its payout testing. Your earnings are recorded and safe, and you can connect your payout account now.</span></div>}
        <div className="card" style={{ gap: 8 }}>
          <b className="small">Payout account</b>
          <div className="gline small"><span>Financial verification</span><b>{verify}</b></div>
          <div className="gline small"><span>Payout method</span><b>{p.payoutDestination ?? "—"}</b></div>
          {p.status === "active" ? (
            <form action={startGrowthPayouts}><button className="btn">{p.stripeAccountId ? (p.payoutsEnabled ? "Update payout method" : "Finish payout setup") : "Connect payout account"}</button></form>
          ) : <span className="xs muted">Payout setup opens while your partnership is active.</span>}
          <span className="xs muted">Bank account or eligible debit card, through Stripe. Stripe verifies your identity and collects tax information securely — Nearest never stores your bank, card or tax ID numbers.</span>
        </div>
        <div className="card small" style={{ gap: 4 }}>
          <b>How payouts work</b>
          <span className="muted">Commissions are pending for {rules.holdDays} days after the booking completes, then available. On the {rules.payoutDay}th of each month, available balances of {usd(rules.minPayoutCents)} or more are paid. Smaller balances carry forward.</span>
        </div>
        <div className="card" style={{ gap: 0 }}>
          <b className="small" style={{ marginBottom: 6 }}>Payout history</b>
          {list.length === 0 && <span className="small muted">No payouts yet.</span>}
          {list.map((po) => (
            <div key={po.id} className="gline small">
              <span>{day(po.sentAt ?? po.createdAt)}{po.failure && po.status !== "sent" ? <><br /><span className="xs muted">{po.failure}</span></> : null}</span>
              <span style={{ textAlign: "right" }}><b>{usd(po.amountCents)}</b><br /><span className={po.status === "failed" ? "tag bad" : po.status === "sent" ? "tag ok" : "tag"}>{PAYOUT_STATUS[po.status]}</span></span>
            </div>
          ))}
        </div>
      </>
    );
  }

  async function Agreements() {
    const docs = await currentDocs();
    const signed = await db.select({ s: growthSignatures, d: growthDocs }).from(growthSignatures).innerJoin(growthDocs, eq(growthDocs.id, growthSignatures.docId)).where(eq(growthSignatures.partnerId, p.id)).orderBy(desc(growthSignatures.signedAt));
    const photoDoc = docs.find((d) => d.key === "photo");
    return (
      <>
        {need.length > 0 && (
          <div className="card" style={{ gap: 10 }}>
            <b>{p.status === "approved" ? "Sign your agreements" : "Updated agreement to sign"}</b>
            <span className="small muted">Open each agreement and read it to the end. One signature signs them all. Your referral links turn on once you sign.</span>
            <SignAgreementsForm docs={need.map((d) => ({ id: d.id, title: d.title, version: d.version, body: d.body }))} legalName={`${p.legalFirst} ${p.legalLast}`} />
          </div>
        )}
        <div className="card" style={{ gap: 0 }}>
          <b className="small" style={{ marginBottom: 6 }}>My signed agreements</b>
          {signed.length === 0 && <span className="small muted">Nothing signed yet.</span>}
          {signed.map(({ s, d }) => (
            <div key={s.id} className="gline small"><span>{d.title}<br /><span className="xs muted">Version {d.version} · signed {day(s.signedAt)}</span></span><a className="link small" href={`/api/growth/signature/${s.id}`}>Download PDF</a></div>
          ))}
        </div>
        {photoDoc && open && (
          <div className="card" style={{ gap: 8 }}>
            <b className="small">Optional — photo for promotion</b>
            <span className="xs muted">Separate from your agreements. Saying no never affects your partnership.</span>
            <PhotoConsentForm on={p.photoPromoOk} body={photoDoc.body} legalName={`${p.legalFirst} ${p.legalLast}`} />
          </div>
        )}
      </>
    );
  }

  function Profile() {
    return (
      <>
        <div className="card" style={{ gap: 8 }}>
          <b className="small">Who will you bring to Nearest?</b>
          <div className="row" style={{ gap: 8 }}>
            {(["pro", "customer", "both"] as const).map((f) => (
              <form key={f} action={setFocus}><input type="hidden" name="focus" value={f} /><button className={p.focus === f ? "chip on" : "chip"} aria-pressed={p.focus === f}>{FOCUS_LABEL[f]}</button></form>
            ))}
          </div>
        </div>
        <div className="card" style={{ gap: 10 }}>
          <div className="row between" style={{ alignItems: "center" }}><b className="small">Profile</b><PhotoChange /></div>
          <div className="gline small"><span>Legal name</span><b>{p.legalFirst} {p.legalLast}</b></div>
          <div className="gline small"><span>Email</span><b>{p.email}</b></div>
          <div className="gline small"><span>Mobile</span><b>{p.phone}</b></div>
          <div className="gline small"><span>Location</span><b>{p.city}, {p.state} {p.zip}</b></div>
          <span className="xs muted">To change your legal name, email, phone or location, email support@usenearest.com.</span>
          <ProfileForm p={{ display: p.displayName, socials: p.socials ?? {}, website: p.website ?? "", nReferrals: p.notify?.referrals !== false, nStatements: p.notify?.statements !== false }} />
        </div>
        {!["terminated", "declined"].includes(p.status) && <div className="card" style={{ gap: 8 }}><b className="small">End my partnership</b><LeaveForm /></div>}
      </>
    );
  }
}
