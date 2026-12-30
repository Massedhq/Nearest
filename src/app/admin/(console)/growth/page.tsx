import Link from "next/link";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { db, growthPartners, growthInvites, growthPayouts, growthCommissions, growthDocs, growthMaterials } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { CopyButton } from "@/components/CopyButton";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { MaterialUpload } from "@/components/growth/MaterialUpload";
import { requireMainOwner } from "@/lib/admin";
import { ensureGrowth, getRules, allStates, currentDocs } from "@/lib/growth/core";
import { programTotals, referralRows, eligibility } from "@/lib/growth/engine";
import { LEVEL_NAME, STATUS_LABEL, COMMISSION_STATUS, PAYOUT_STATUS, FOCUS_LABEL, usd, partnerNo } from "@/lib/growth/rules";
import { DOC_ORDER, ADDENDA } from "@/lib/growth/docs-default";
import { SITE_URL } from "@/lib/public/site";
import { US_STATES } from "@/lib/markets";
import { bookingCode } from "@/lib/bookings";
import {
  saveStateSpots, createGrowthInvite, revokeGrowthInvite, approveGrowthPartner, setGrowthStatus, approvePromotion, reverseGrowthCommission, restoreGrowthCommission,
  approveGrowthPayout, retryGrowthPayout, cancelGrowthPayout, runGrowthNow, saveGrowthRules, saveGrowthDoc, publishGrowthDoc, deleteGrowthDraft, toggleGrowthMaterial, sendGrowthAnnouncement,
} from "@/app/admin/growth-actions";

export const metadata = { title: "Growth Partners" };
export const dynamic = "force-dynamic";

const TZ = "America/Chicago";
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : "—");
const TABS: [string, string][] = [["overview", "Overview"], ["applications", "Applications"], ["partners", "Partners"], ["promotions", "Promotions"], ["commissions", "Commissions"], ["payouts", "Payouts"], ["agreements", "Agreements"], ["materials", "Materials"], ["invites", "Invitations"], ["announce", "Announcements"], ["settings", "Settings"]];
const Kpi = ({ n, l }: { n: string | number; l: string }) => <div className="card" style={{ gap: 2, padding: 14 }}><span className="xs muted">{l}</span><b style={{ fontSize: 22 }}>{n}</b></div>;

/** Main owner only: the whole Growth Partner program — spots, approvals, money, agreements and payouts. */
export default async function GrowthAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user } = await requireMainOwner({ page: true });
  await ensureGrowth();
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "overview";
  const rules = await getRules();
  return (
    <>
      <AdminHead eyebrow="Growth Partners" title="Nearest Founding Growth Partners" right={<span className="row" style={{ gap: 8 }}><a className="btn ghost sm" style={{ width: "auto" }} href="/growth" target="_blank" rel="noreferrer">Open the portal</a></span>} />
      {sp.msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{sp.msg}</span></div>}
      {!rules.payoutsOn && <div className="card warn small" style={{ marginBottom: 12 }}><span>Payouts are <b>off</b>. Commissions are tracked, but no money moves until you test Stripe payouts and turn them on in Settings. Have a Texas attorney review the agreements before inviting partners.</span></div>}
      <nav className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
        {TABS.map(([k, l]) => <Link key={k} href={`/admin/growth?tab=${k}`} className={tab === k ? "chip on" : "chip"}>{l}</Link>)}
      </nav>
      {tab === "overview" && <Overview />}
      {tab === "applications" && <Applications />}
      {tab === "partners" && <Partners />}
      {tab === "promotions" && <Promotions />}
      {tab === "commissions" && <Commissions />}
      {tab === "payouts" && <Payouts />}
      {tab === "agreements" && <Agreements />}
      {tab === "materials" && <Materials />}
      {tab === "invites" && <Invites />}
      {tab === "announce" && <Announce />}
      {tab === "settings" && <Settings />}
    </>
  );

  async function Overview() {
    const [t, states] = await Promise.all([programTotals(), allStates()]);
    const tx = states.find((s) => s.state === "TX");
    return (
      <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 14 }}>
          <Kpi n={t.approved} l="Approved partners" /><Kpi n={tx ? `${tx.left} of ${tx.capacity}` : "—"} l="Texas spots left" /><Kpi n={t.pending} l="Pending registrations" /><Kpi n={t.waitlisted} l="Waitlisted" />
          <Kpi n={t.active} l="Active" /><Kpi n={`${t.suspended} / ${t.terminated}`} l="Suspended / terminated" />
          <Kpi n={t.pros} l="Professional referrals" /><Kpi n={t.students} l="Student referrals" /><Kpi n={t.customers} l="Public customer referrals" /><Kpi n={t.bookings} l="Completed referral bookings" />
          <Kpi n={usd(t.gross)} l="Gross booking revenue" /><Kpi n={usd(t.owed)} l="Commissions owed (unpaid)" /><Kpi n={usd(t.available)} l="Available" /><Kpi n={usd(t.pendingAmt)} l="Pending" /><Kpi n={usd(t.paid)} l="Paid" />
          <Kpi n={usd(t.retained)} l="Nearest retained (fees − commissions)" />
        </div>
        <div className="acols">
          <div className="card" style={{ gap: 10 }}>
            <b>Spots by state</b>
            <span className="xs muted">Change the number of founding spots any time. Lowering it never removes anyone — new approvals just wait until there&apos;s room. Enrollment closes by itself when a state is full (new sign-ups go to the waitlist).</span>
            {states.map((s) => (
              <form key={s.state} action={saveStateSpots} className="row" style={{ gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: "1px solid #1C1C1F", paddingTop: 10 }}>
                <input type="hidden" name="state" value={s.state} />
                <b style={{ minWidth: 40 }}>{s.state}</b>
                <label className="field" style={{ width: 120 }}><span>Spots</span><input name="capacity" type="number" min={0} max={100000} defaultValue={s.capacity} /></label>
                <label className="xs row" style={{ gap: 4 }}><input type="checkbox" name="open" defaultChecked={s.open} /> Open</label>
                <span className="xs muted grow">{s.taken} taken · {s.left} left · {s.pending} pending · {s.waitlisted} waitlisted</span>
                <button className="btn sm" style={{ width: "auto" }}>Save</button>
              </form>
            ))}
            <form action={saveStateSpots} className="row" style={{ gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: "1px solid #1C1C1F", paddingTop: 10 }}>
              <label className="field" style={{ minWidth: 160 }}><span>Authorize a new state</span><select name="state">{US_STATES.filter(([c]) => !states.some((s) => s.state === c)).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
              <label className="field" style={{ width: 120 }}><span>Spots</span><input name="capacity" type="number" min={0} defaultValue={100} /></label>
              <label className="xs row" style={{ gap: 4 }}><input type="checkbox" name="open" defaultChecked /> Open</label>
              <button className="btn ghost sm" style={{ width: "auto" }}>Authorize</button>
            </form>
          </div>
          <div className="card" style={{ gap: 10 }}>
            <b>Run the commission check now</b>
            <span className="xs muted">It runs on its own every 15 minutes: new commissions from completed bookings, pending → available after {rules.holdDays} days, reversals, and payouts on the {rules.payoutDay}th.</span>
            <form action={runGrowthNow}><button className="btn ghost sm" style={{ width: "auto" }}>Run it now</button></form>
            <b style={{ marginTop: 8 }}>Exports</b>
            {[["partners", "Partners"], ["referrals", "Referrals (counts, no personal details)"], ["commissions", "Commission ledger"], ["payouts", "Payouts"]].map(([k, l]) => <a key={k} className="link small" href={`/api/admin/growth/export?type=${k}`}>Download {l} (CSV)</a>)}
          </div>
        </div>
      </>
    );
  }

  async function Applications() {
    const list = await db.select().from(growthPartners).where(inArray(growthPartners.status, ["pending", "waitlisted", "declined"])).orderBy(growthPartners.createdAt);
    return <PartnerTable rows={list} actions />;
  }

  async function Partners() {
    const st = sp.st && ["approved", "active", "suspended", "terminated"].includes(sp.st) ? [sp.st] : ["approved", "active", "suspended", "terminated"];
    const list = await db.select().from(growthPartners).where(inArray(growthPartners.status, st)).orderBy(desc(growthPartners.createdAt));
    return (
      <>
        <div className="row" style={{ gap: 6, marginBottom: 10 }}>{[["", "All"], ["active", "Active"], ["approved", "Approved (not signed)"], ["suspended", "Suspended"], ["terminated", "Terminated"]].map(([k, l]) => <Link key={k} className={(sp.st ?? "") === k ? "chip on" : "chip"} href={`/admin/growth?tab=partners${k ? `&st=${k}` : ""}`}>{l}</Link>)}</div>
        <PartnerTable rows={list} />
      </>
    );
  }

  function PartnerTable({ rows, actions }: { rows: (typeof growthPartners.$inferSelect)[]; actions?: boolean }) {
    return (
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Partner</th><th>Location</th><th>Focus</th><th>Status</th><th>Level</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="empty">Nobody here yet.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id}>
                <td><Link className="link small" href={`/admin/growth/${p.id}`}>{p.displayName}</Link><br /><span className="xs muted">{p.legalFirst} {p.legalLast} · {partnerNo(p.number)}</span></td>
                <td className="small">{p.city}, {p.state}</td>
                <td className="small">{FOCUS_LABEL[p.focus]}</td>
                <td className="small">{STATUS_LABEL[p.status]}{p.statusNote ? <><br /><span className="xs muted">{p.statusNote}</span></> : null}</td>
                <td className="small">{p.level}{p.pendingLevel ? ` → ${p.pendingLevel}` : ""}</td>
                <td className="small">{day(p.createdAt)}</td>
                <td>{actions && (
                  <span className="row" style={{ gap: 6 }}>
                    <form action={approveGrowthPartner}><input type="hidden" name="id" value={p.id} /><button className="btn sm" style={{ width: "auto" }}>Approve</button></form>
                    {p.status !== "waitlisted" && <form action={setGrowthStatus}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="waitlisted" /><button className="btn ghost sm" style={{ width: "auto" }}>Waitlist</button></form>}
                    {p.status !== "declined" && <form action={setGrowthStatus}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="declined" /><button className="link xs">Decline</button></form>}
                  </span>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  async function Promotions() {
    const list = await db.select().from(growthPartners).where(eq(growthPartners.status, "active"));
    const rows = [];
    for (const p of list) {
      if (p.level >= 3) continue;
      const e = eligibility(p, await referralRows(p.id), rules);
      rows.push({ p, e });
    }
    rows.sort((a, b) => Number(b.e.eligible) - Number(a.e.eligible));
    return (
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Partner</th><th>Now</th><th>Months</th><th>Streak</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="empty">No active partners below Level 3.</td></tr>}
            {rows.map(({ p, e }) => (
              <tr key={p.id}>
                <td><Link className="link small" href={`/admin/growth/${p.id}`}>{p.displayName}</Link></td>
                <td className="small">{LEVEL_NAME[p.level]}</td>
                <td className="small">{e.monthsDone} / {e.need?.minMonths}</td>
                <td className="small">{e.streak} / {e.need?.streak}</td>
                <td className="small">{p.pendingLevel ? `Approved — waiting for signature (Level ${p.pendingLevel})` : e.eligible ? <b>Qualifies for Level {e.next}</b> : <span className="xs muted">{e.remaining.join(" · ")}</span>}</td>
                <td>{!p.pendingLevel && (
                  <form action={approvePromotion} className="row" style={{ gap: 6, alignItems: "center" }}>
                    <input type="hidden" name="id" value={p.id} />
                    {p.level === 2 && <label className="xs row" style={{ gap: 4 }}><input type="checkbox" name="profit" /> Profitability reviewed</label>}
                    <button className={e.eligible ? "btn sm" : "btn ghost sm"} style={{ width: "auto" }}>Approve Level {p.level + 1}</button>
                  </form>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  async function Commissions() {
    const st = sp.st && ["pending", "available", "paid", "reversed", "held"].includes(sp.st) ? sp.st : null;
    const list = await db.select({ c: growthCommissions, name: growthPartners.displayName }).from(growthCommissions).innerJoin(growthPartners, eq(growthPartners.id, growthCommissions.partnerId))
      .where(st ? sql`${growthCommissions.status} = ${st} and ${growthCommissions.amountCents} <> 0` : sql`${growthCommissions.amountCents} <> 0`).orderBy(desc(growthCommissions.createdAt)).limit(300);
    return (
      <>
        <div className="row" style={{ gap: 6, marginBottom: 10 }}>{[["", "All"], ["pending", "Pending"], ["available", "Available"], ["held", "On hold"], ["paid", "Paid"], ["reversed", "Reversed"]].map(([k, l]) => <Link key={k} className={(sp.st ?? "") === k ? "chip on" : "chip"} href={`/admin/growth?tab=commissions${k ? `&st=${k}` : ""}`}>{l}</Link>)}</div>
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Date</th><th>Partner</th><th>Booking</th><th>Side</th><th>Amount</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={7} className="empty">No commissions yet.</td></tr>}
              {list.map(({ c, name }) => (
                <tr key={c.id}>
                  <td className="small">{day(c.earnedAt)}</td>
                  <td className="small"><Link className="link small" href={`/admin/growth/${c.partnerId}`}>{name}</Link></td>
                  <td className="small">{c.bookingId ? <Link className="link small" href={`/admin/bookings/${c.bookingId}`}>{bookingCode(c.bookingNumber ?? 0)}</Link> : c.kind}</td>
                  <td className="small">{c.side}{c.kind !== "commission" ? ` · ${c.kind}` : ""}</td>
                  <td className="small">{usd(c.amountCents)}</td>
                  <td className="small">{COMMISSION_STATUS[c.status]}{c.reason ? <><br /><span className="xs muted">{c.reason}</span></> : null}</td>
                  <td>
                    {c.kind === "commission" && c.status !== "reversed" && <form action={reverseGrowthCommission} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={c.id} /><input name="reason" placeholder="Reason" style={{ width: 120 }} /><button className="link xs">Reverse</button></form>}
                    {c.kind === "commission" && c.status === "reversed" && c.amountCents > 0 && <form action={restoreGrowthCommission}><input type="hidden" name="id" value={c.id} /><button className="link xs">Restore</button></form>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="xs muted">Add a manual adjustment from a partner&apos;s page.</p>
      </>
    );
  }

  async function Payouts() {
    const list = await db.select({ po: growthPayouts, name: growthPartners.displayName, ready: growthPartners.payoutsEnabled }).from(growthPayouts).innerJoin(growthPartners, eq(growthPartners.id, growthPayouts.partnerId)).orderBy(desc(growthPayouts.createdAt)).limit(200);
    let balance: string | null = null;
    if (rules.payoutsOn) { try { const { stripe } = await import("@/lib/stripe"); const b = await stripe().balance.retrieve(); balance = usd(b.available.filter((x) => x.currency === "usd").reduce((a, x) => a + x.amount, 0)); } catch { balance = null; } }
    const [{ due }] = (await db.execute(sql`select coalesce(sum(amount_cents),0)::int as due from growth_payouts where status = 'awaiting_approval'`)).rows as { due: number }[];
    const [{ sent }] = (await db.execute(sql`select coalesce(sum(amount_cents),0)::int as sent from growth_payouts where status = 'sent'`)).rows as { sent: number }[];
    const [{ paidLines }] = (await db.execute(sql`select coalesce(sum(amount_cents),0)::int as "paidLines" from growth_commissions where status = 'paid'`)).rows as { paidLines: number }[];
    return (
      <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 14 }}>
          <Kpi n={usd(due)} l="Waiting for your approval" /><Kpi n={usd(sent)} l="Sent (all time)" /><Kpi n={balance ?? "—"} l="Stripe available balance" />
          <Kpi n={sent === paidLines ? "Matches" : `Check: ${usd(sent)} vs ${usd(paidLines)}`} l="Reconciliation (payouts vs paid lines)" />
        </div>
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Scheduled</th><th>Partner</th><th>Amount</th><th>Status</th><th>Stripe</th><th /></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={6} className="empty">No payouts yet. On the {rules.payoutDay}th, partners with {usd(rules.minPayoutCents)}+ available and a verified payout account appear here{rules.payoutsOn ? "" : " (once payouts are on)"}.</td></tr>}
              {list.map(({ po, name, ready }) => (
                <tr key={po.id}>
                  <td className="small">{po.period} · {day(po.createdAt)}</td>
                  <td className="small"><Link className="link small" href={`/admin/growth/${po.partnerId}`}>{name}</Link>{!ready && <><br /><span className="xs muted">Payout account not verified</span></>}</td>
                  <td className="small">{usd(po.amountCents)}</td>
                  <td className="small">{PAYOUT_STATUS[po.status]}{po.failure ? <><br /><span className="xs muted">{po.failure}</span></> : null}</td>
                  <td className="xs muted">{po.transferId ?? "—"}</td>
                  <td>
                    {po.status === "awaiting_approval" && <span className="row" style={{ gap: 6 }}><form action={approveGrowthPayout}><input type="hidden" name="id" value={po.id} /><button className="btn sm" style={{ width: "auto" }}>Approve &amp; send</button></form><form action={cancelGrowthPayout}><input type="hidden" name="id" value={po.id} /><button className="link xs">Cancel</button></form></span>}
                    {po.status === "failed" && <form action={retryGrowthPayout}><input type="hidden" name="id" value={po.id} /><button className="btn ghost sm" style={{ width: "auto" }}>Try again</button></form>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  async function Agreements() {
    const all = await db.select().from(growthDocs).orderBy(desc(growthDocs.createdAt));
    const current = await currentDocs();
    const keys = [...DOC_ORDER, ...ADDENDA];
    const pick = sp.doc && keys.includes(sp.doc) ? sp.doc : null;
    const cur = pick ? current.find((d) => d.key === pick) : null;
    return (
      <div className="acols">
        <div className="card" style={{ gap: 6 }}>
          <b>Agreements</b>
          <span className="xs muted">Drafts written for Nearest — have a qualified Texas attorney review them before partners sign. Every published version is kept forever; partners&apos; signed versions are never replaced. Publishing a <b>material</b> change asks every partner to sign again (their links pause until they do).</span>
          {keys.map((k) => {
            const d = current.find((x) => x.key === k);
            const drafts = all.filter((x) => x.key === k && x.status === "draft").length;
            return <Link key={k} href={`/admin/growth?tab=agreements&doc=${k}`} className="row between small" style={{ borderTop: "1px solid #1C1C1F", paddingTop: 6, textDecoration: "none", fontWeight: pick === k ? 700 : 400 }}><span>{d?.title ?? k}</span><span className="xs muted">v{d?.version ?? "—"}{drafts ? ` · ${drafts} draft` : ""}{d && !d.required ? " · optional" : ""}</span></Link>;
          })}
        </div>
        <div className="col" style={{ gap: 12 }}>
          {!pick && <div className="card small"><span>Choose an agreement to read, edit or publish a new version.</span></div>}
          {pick && all.filter((x) => x.key === pick && x.status === "draft").map((d) => (
            <div key={d.id} className="card warn" style={{ gap: 8 }}>
              <b className="small">Draft v{d.version} — {d.material ? "material (partners sign again)" : "not material"}{d.required ? "" : " · optional"}</b>
              <div style={{ whiteSpace: "pre-wrap", maxHeight: 260, overflowY: "auto" }} className="small">{d.body}</div>
              <span className="row" style={{ gap: 8 }}><form action={publishGrowthDoc}><input type="hidden" name="id" value={d.id} /><button className="btn sm" style={{ width: "auto" }}>Publish</button></form><form action={deleteGrowthDraft}><input type="hidden" name="id" value={d.id} /><button className="link xs">Delete draft</button></form></span>
            </div>
          ))}
          {pick && (
            <form action={saveGrowthDoc} className="card" style={{ gap: 10 }}>
              <input type="hidden" name="key" value={pick} />
              <b className="small">{cur ? `Edit — current version ${cur.version}` : "New agreement"}</b>
              <label className="field"><span>Title</span><input name="title" defaultValue={cur?.title ?? ""} required /></label>
              <label className="field"><span>Full text</span><textarea name="body" rows={18} defaultValue={cur?.body ?? ""} required /></label>
              <label className="xs row" style={{ gap: 6 }}><input type="checkbox" name="required" defaultChecked={cur?.required ?? true} /> Required to activate links</label>
              <label className="xs row" style={{ gap: 6 }}><input type="checkbox" name="material" defaultChecked /> Material change (compensation or contract terms) — partners must sign again</label>
              <button className="btn sm" style={{ width: "auto" }}>Save as a new draft</button>
            </form>
          )}
          {pick && <div className="card" style={{ gap: 4 }}><b className="small">Version history</b>{all.filter((x) => x.key === pick).map((d) => <span key={d.id} className="xs muted">v{d.version} · {d.status}{d.publishedAt ? ` · published ${day(d.publishedAt)}` : ""}</span>)}</div>}
        </div>
      </div>
    );
  }

  async function Materials() {
    const list = await db.select().from(growthMaterials).orderBy(desc(growthMaterials.createdAt));
    return (
      <div className="acols">
        <div className="card" style={{ gap: 0 }}>
          <b style={{ marginBottom: 8 }}>Approved marketing materials</b>
          {list.length === 0 && <span className="small muted">Nothing yet.</span>}
          {list.map((m) => (
            <div key={m.id} className="row between small" style={{ borderTop: "1px solid #1C1C1F", padding: "8px 0", gap: 8 }}>
              <span><a className="link small" href={m.fileUrl} target="_blank" rel="noreferrer">{m.title}</a>{m.active ? "" : " (hidden)"}<br /><span className="xs muted">{m.description}</span></span>
              <span className="row" style={{ gap: 6 }}>
                <form action={toggleGrowthMaterial}><input type="hidden" name="id" value={m.id} /><button className="link xs">{m.active ? "Hide" : "Show"}</button></form>
                <form action={toggleGrowthMaterial}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="delete" value="1" /><ConfirmSubmit label="Delete" ask="Delete this file?" /></form>
              </span>
            </div>
          ))}
        </div>
        <div className="card" style={{ gap: 8 }}><b>Upload a material</b><MaterialUpload userId={user.id} /></div>
      </div>
    );
  }

  async function Invites() {
    const list = await db.select().from(growthInvites).orderBy(desc(growthInvites.createdAt)).limit(100);
    const soon = new Date(Date.now() + 7 * 86400000).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T");
    return (
      <div className="acols">
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Invitation</th><th>Uses</th><th>Expires</th><th>Link</th><th /></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={5} className="empty">No invitations yet.</td></tr>}
              {list.map((i) => {
                const link = `${SITE_URL}/growth/join/${i.token}`;
                const live = i.status === "active" && i.uses < i.maxUses && i.expiresAt.getTime() > Date.now();
                return (
                  <tr key={i.id}>
                    <td className="small">{i.label || "Invitation"}{i.email ? <><br /><span className="xs muted">only {i.email}</span></> : null}</td>
                    <td className="small">{i.uses} / {i.maxUses}</td>
                    <td className="small">{day(i.expiresAt)}{!live ? " · off" : ""}</td>
                    <td>{live ? <CopyButton text={link} /> : <span className="xs muted">—</span>}</td>
                    <td>{i.status === "active" && <form action={revokeGrowthInvite}><input type="hidden" name="id" value={i.id} /><button className="link xs">Turn off</button></form>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <form action={createGrowthInvite} className="card" style={{ gap: 10 }}>
          <b>Make a secure invitation link</b>
          <label className="field"><span>Label (for you)</span><input name="label" placeholder="Jordan — creator" maxLength={80} /></label>
          <label className="field"><span>Only this email may use it (optional)</span><input name="email" type="email" /></label>
          <label className="field"><span>How many people can use it</span><input name="uses" type="number" min={1} max={500} defaultValue={1} /></label>
          <label className="field"><span>Expires (Central time)</span><input name="expiresAt" type="datetime-local" defaultValue={soon} required /></label>
          <button className="btn sm" style={{ width: "auto" }}>Make link</button>
          <span className="xs muted">Partners can also invite others with their own invite link. Everyone still needs your approval and counts toward the state&apos;s spots.</span>
        </form>
      </div>
    );
  }

  function Announce() {
    return (
      <form action={sendGrowthAnnouncement} className="card" style={{ gap: 10, maxWidth: 640 }}>
        <b>Send a partner announcement</b>
        <label className="field"><span>Title</span><input name="title" required maxLength={120} /></label>
        <label className="field"><span>Message</span><textarea name="body" rows={6} required maxLength={2000} /></label>
        <label className="field"><span>Who</span><select name="audience"><option value="active">Active and approved partners</option><option value="everyone">Everyone (incl. pending and waitlist)</option></select></label>
        <label className="xs row" style={{ gap: 6 }}><input type="checkbox" name="email" defaultChecked /> Also email it</label>
        <button className="btn sm" style={{ width: "auto" }}>Send</button>
        <span className="xs muted">It appears in every partner&apos;s dashboard updates. Never a text message.</span>
      </form>
    );
  }

  function Settings() {
    const r = rules;
    const num = (name: string, label: string, v: number, step = "1") => <label className="field" style={{ minWidth: 130 }}><span>{label}</span><input name={name} type="number" step={step} defaultValue={v} /></label>;
    return (
      <form action={saveGrowthRules} className="col" style={{ gap: 14, maxWidth: 820 }}>
        <div className="card" style={{ gap: 10 }}>
          <b>Program switches</b>
          <label className="small row" style={{ gap: 6 }}><input type="checkbox" name="enrollmentOpen" defaultChecked={r.enrollmentOpen} /> Enrollment open (invitation links can create accounts)</label>
          <label className="small row" style={{ gap: 6 }}><input type="checkbox" name="payoutsOn" defaultChecked={r.payoutsOn} /> Payouts on — only after you&apos;ve tested a real Stripe payout end to end</label>
          <label className="small row" style={{ gap: 6 }}><input type="checkbox" name="publicCustomers" defaultChecked={r.publicCustomers} /> Customer links also credit non-student (18+) customer accounts</label>
        </div>
        <div className="card" style={{ gap: 10 }}>
          <b>Compensation (applies to new referrals only)</b>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>{num("r1", "Level 1 $ per side", r.rates[0] / 100, "0.01")}{num("r2", "Level 2 $ per side", r.rates[1] / 100, "0.01")}{num("r3", "Level 3 $ per side", r.rates[2] / 100, "0.01")}{num("months", "Earning months", r.months)}</div>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>{num("holdDays", "Pending days", r.holdDays)}{num("minPayout", "Minimum payout $", r.minPayoutCents / 100, "0.01")}{num("payoutDay", "Payout day of month", r.payoutDay)}{num("cookieDays", "Link remembered (days)", r.cookieDays)}</div>
        </div>
        <div className="card" style={{ gap: 10 }}>
          <b>Promotion requirements</b>
          <span className="xs muted">Level 2 — Growth Ambassador</span>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>{num("p2m", "Months as partner", r.promo[2].minMonths)}{num("p2v", "Verified per month", r.promo[2].verified)}{num("p2b", "First bookings per month", r.promo[2].booked)}{num("p2s", "Months in a row", r.promo[2].streak)}</div>
          <span className="xs muted">Level 3 — Executive Growth Partner</span>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>{num("p3m", "Months as partner", r.promo[3].minMonths)}{num("p3v", "Verified per month", r.promo[3].verified)}{num("p3b", "First bookings per month", r.promo[3].booked)}{num("p3s", "Months in a row", r.promo[3].streak)}</div>
        </div>
        <button className="btn sm" style={{ width: "auto" }}>Save settings</button>
        <span className="xs muted">Changing rates never changes existing referrals. When compensation changes, publish a new Compensation agreement (Agreements tab) so partners sign the new terms.</span>
      </form>
    );
  }
}
