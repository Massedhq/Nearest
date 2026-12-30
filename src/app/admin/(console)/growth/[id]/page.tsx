import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, ne, and } from "drizzle-orm";
import { db, growthPartners, growthCommissions, growthPayouts, growthSignatures, growthDocs } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { getRules, docsToSign, linksOn } from "@/lib/growth/core";
import { balances, referralRows, networkStats, eligibility } from "@/lib/growth/engine";
import { LEVEL_NAME, STATUS_LABEL, COMMISSION_STATUS, PAYOUT_STATUS, FOCUS_LABEL, usd, partnerNo } from "@/lib/growth/rules";
import { bookingCode } from "@/lib/bookings";
import { setGrowthStatus, addGrowthAdjustment, markReferralFraud, reverseGrowthCommission, approveGrowthPartner } from "@/app/admin/growth-actions";

export const dynamic = "force-dynamic";
const TZ = "America/Chicago";
const day = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : "—");

/** Main owner: one Growth Partner — profile, signed agreements, referrals, ledger, payouts and status controls. */
export default async function GrowthPartnerAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const { msg } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, id) });
  if (!p) notFound();
  const [rules, bal, refs, need, on, ledger, payouts, sigs] = await Promise.all([
    getRules(), balances(p.id), referralRows(p.id), docsToSign(p.id), linksOn(p),
    db.select().from(growthCommissions).where(and(eq(growthCommissions.partnerId, p.id), ne(growthCommissions.amountCents, 0))).orderBy(desc(growthCommissions.createdAt)).limit(150),
    db.select().from(growthPayouts).where(eq(growthPayouts.partnerId, p.id)).orderBy(desc(growthPayouts.createdAt)),
    db.select({ s: growthSignatures, d: growthDocs }).from(growthSignatures).innerJoin(growthDocs, eq(growthDocs.id, growthSignatures.docId)).where(eq(growthSignatures.partnerId, p.id)).orderBy(desc(growthSignatures.signedAt)),
  ]);
  const net = networkStats(refs);
  const e = eligibility(p, refs, rules);
  const invitedBy = p.invitedByPartnerId ? await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, p.invitedByPartnerId), columns: { id: true, displayName: true } }) : null;
  return (
    <>
      <AdminHead eyebrow={`Growth Partners · ${partnerNo(p.number)}`} title={p.displayName} right={<Link className="btn ghost sm" style={{ width: "auto" }} href="/admin/growth?tab=partners">All partners</Link>} />
      {msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{msg}</span></div>}
      <div className="acols" style={{ marginBottom: 14 }}>
        <div className="card" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 12, alignItems: "center" }}>
            {p.photoUrl && <img src={`/api/growth/photo/${p.id}`} alt="" style={{ width: 72, height: 72, borderRadius: 36, objectFit: "cover" }} />}
            <div className="col" style={{ gap: 2 }}><b>{p.legalFirst} {p.legalLast}</b><span className="xs muted">{STATUS_LABEL[p.status]} · {LEVEL_NAME[p.level]}{p.pendingLevel ? ` → ${LEVEL_NAME[p.pendingLevel]} (waiting for signature)` : ""}</span></div>
          </div>
          {([["Email", p.email], ["Mobile", p.phone], ["Date of birth", p.dob], ["Location", `${p.city}, ${p.state} ${p.zip}`], ["Focus", FOCUS_LABEL[p.focus]], ["Link code", p.code ?? "—"], ["Links", on ? "On" : need.length && p.status === "active" ? "Paused — unsigned update" : "Off"], ["Registered", day(p.createdAt)], ["Approved", day(p.approvedAt)], ["Partnership start", day(p.activatedAt)], ["Invited by", invitedBy?.displayName ?? (p.inviteId ? "Your invitation link" : "—")], ["Photo for promotion", p.photoPromoOk ? "Yes" : "No"], ["Payouts", p.payoutsEnabled ? `Verified · ${p.payoutDestination ?? ""}` : p.stripeAccountId ? "Started, not verified" : "Not connected"]] as [string, string][]).map(([k, v]) => <div key={k} className="row between small" style={{ borderTop: "1px solid #1C1C1F", paddingTop: 5 }}><span className="muted">{k}</span><span>{v}</span></div>)}
          {Object.entries(p.socials ?? {}).map(([k, v]) => <div key={k} className="row between small"><span className="muted" style={{ textTransform: "capitalize" }}>{k}</span><span>{v}</span></div>)}
          {p.website && <a className="link small" href={p.website} target="_blank" rel="noreferrer">{p.website}</a>}
        </div>
        <div className="col" style={{ gap: 12 }}>
          <div className="card" style={{ gap: 8 }}>
            <b>Status</b>
            {["pending", "waitlisted", "declined"].includes(p.status) && <form action={approveGrowthPartner}><input type="hidden" name="id" value={p.id} /><button className="btn sm" style={{ width: "auto" }}>Approve</button></form>}
            {["active", "approved"].includes(p.status) && <form action={setGrowthStatus} className="col" style={{ gap: 6 }}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="suspended" /><input name="note" placeholder="Reason (the partner sees it)" /><button className="btn ghost sm" style={{ width: "auto" }}>Suspend</button></form>}
            {p.status === "suspended" && <form action={setGrowthStatus}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="active" /><button className="btn sm" style={{ width: "auto" }}>Reinstate</button></form>}
            {p.status !== "terminated" && (
              <form action={setGrowthStatus} className="col" style={{ gap: 6, borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
                <input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="terminated" />
                <input name="note" placeholder="Reason (the partner sees it)" />
                <label className="xs row" style={{ gap: 6 }}><input type="checkbox" name="forfeit" /> Fraud or serious breach — keep unpaid commissions</label>
                <button className="btn ghost sm" style={{ width: "auto", color: "#F2A38F" }}>Terminate</button>
              </form>
            )}
          </div>
          <div className="card" style={{ gap: 4 }}>
            <b>Money</b>
            {([["Available", bal.available], ["Pending", bal.pending], ["On hold", bal.held], ["Paid", bal.paid], ["Lifetime", bal.lifetime]] as [string, number][]).map(([k, v]) => <div key={k} className="row between small"><span className="muted">{k}</span><b>{usd(v)}</b></div>)}
            <span className="row" style={{ gap: 10, marginTop: 6 }}><a className="link small" href={`/api/growth/transactions?partner=${p.id}`}>Ledger CSV</a></span>
            <form action={addGrowthAdjustment} className="col" style={{ gap: 6, borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
              <input type="hidden" name="id" value={p.id} />
              <span className="xs muted">Manual adjustment (negative to take money back)</span>
              <div className="row" style={{ gap: 6 }}><input name="amount" type="number" step="0.01" placeholder="0.00" style={{ width: 100 }} /><input name="reason" placeholder="Reason (the partner sees it)" style={{ flex: 1 }} /></div>
              <button className="btn ghost sm" style={{ width: "auto" }}>Add adjustment</button>
            </form>
          </div>
          <div className="card small" style={{ gap: 4 }}>
            <b>Growth</b>
            <span>Professionals {net.pro.total} ({net.pro.verified} verified, {net.pro.activated} live) · Customers {net.customer.total} ({net.customer.verified} verified, {net.customer.booked} booked)</span>
            <span className="xs muted">{e.next ? (e.eligible ? `Qualifies for Level ${e.next}.` : `Toward Level ${e.next}: ${e.remaining.join(" · ")}`) : "Highest level."}</span>
          </div>
        </div>
      </div>

      <div className="card" style={{ gap: 0, marginBottom: 14 }}>
        <b style={{ marginBottom: 8 }}>Signed agreements</b>
        {sigs.length === 0 && <span className="small muted">Nothing signed yet.{need.length ? ` ${need.length} required agreement${need.length === 1 ? "" : "s"} waiting.` : ""}</span>}
        {sigs.map(({ s, d }) => <div key={s.id} className="row between small" style={{ borderTop: "1px solid #1C1C1F", padding: "6px 0" }}><span>{d.title} <span className="xs muted">v{d.version} · {day(s.signedAt)} · {s.printedName} · {s.ip ?? "no IP"}</span></span><a className="link small" href={`/api/growth/signature/${s.id}`}>PDF</a></div>)}
      </div>

      <div className="card" style={{ padding: 0, overflowX: "auto", marginBottom: 14 }}>
        <table className="tbl">
          <thead><tr><th>Referral</th><th>Joined</th><th>Verified</th><th>First booking</th><th>Earns until</th><th>Rate</th><th>Earned</th><th /></tr></thead>
          <tbody>
            {refs.length === 0 && <tr><td colSpan={8} className="empty">No referrals yet.</td></tr>}
            {refs.map((r) => (
              <tr key={r.id}>
                <td className="small">{r.side === "pro" ? "Professional" : r.account_kind === "student" ? "Student" : "Customer"} <span className="xs muted">#{r.id.slice(0, 6)}</span>{r.status !== "active" ? <b> · {r.status}</b> : null}</td>
                <td className="small">{day(r.created_at)}</td>
                <td className="small">{r.verified ? "Yes" : "No"}{r.activated ? " · live" : ""}</td>
                <td className="small">{day(r.first_paid_at)}</td>
                <td className="small">{day(r.ends_at)}</td>
                <td className="small">{r.bookings} bookings</td>
                <td className="small">{usd(r.earned)}</td>
                <td>{r.status === "active" && <form action={markReferralFraud} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={r.id} /><input name="reason" placeholder="Reason" style={{ width: 110 }} /><button className="link xs">Mark fraud</button></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="acols">
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Date</th><th>Booking</th><th>Side</th><th>Amount</th><th>Status</th><th /></tr></thead>
            <tbody>
              {ledger.length === 0 && <tr><td colSpan={6} className="empty">No commissions yet.</td></tr>}
              {ledger.map((c) => (
                <tr key={c.id}>
                  <td className="small">{day(c.earnedAt)}</td>
                  <td className="small">{c.bookingId ? <Link className="link small" href={`/admin/bookings/${c.bookingId}`}>{bookingCode(c.bookingNumber ?? 0)}</Link> : c.kind}</td>
                  <td className="small">{c.side}</td>
                  <td className="small">{usd(c.amountCents)}</td>
                  <td className="small">{COMMISSION_STATUS[c.status]}{c.reason ? <><br /><span className="xs muted">{c.reason}</span></> : null}</td>
                  <td>{c.kind === "commission" && c.status !== "reversed" && <form action={reverseGrowthCommission}><input type="hidden" name="id" value={c.id} /><button className="link xs">Reverse</button></form>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ gap: 0 }}>
          <b style={{ marginBottom: 8 }}>Payouts</b>
          {payouts.length === 0 && <span className="small muted">No payouts yet.</span>}
          {payouts.map((po) => <div key={po.id} className="row between small" style={{ borderTop: "1px solid #1C1C1F", padding: "6px 0" }}><span>{po.period}{po.failure ? <><br /><span className="xs muted">{po.failure}</span></> : null}</span><span>{usd(po.amountCents)} · {PAYOUT_STATUS[po.status]}</span></div>)}
        </div>
      </div>
    </>
  );
}
