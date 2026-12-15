import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, coBusinesses, coCallReports, coFollowUps, coCorrections, coPromotions, coDeliveries, coEmployees } from "@/db";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { ReportCard } from "@/components/co/ReportCard";
import { editBusiness, setBusinessStatus, reviewCorrection, followUpAction } from "@/app/admin/co-actions";
import { PARTICIPATION, OUTCOMES, PROMO_STATUS, DELIVERY, REMOVAL, VERIFY, fullAddress } from "@/lib/co/constants";

export const metadata = { title: "Business" };
export const dynamic = "force-dynamic";
const tx = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function Business({ params }: { params: Promise<{ id: string }> }) {
  const { campaign, campaigns } = await coPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await db.query.coBusinesses.findFirst({ where: eq(coBusinesses.id, id) });
  if (!b) notFound();
  const [reports, fus, corr, promo, del, emp] = await Promise.all([
    db.select().from(coCallReports).where(eq(coCallReports.businessId, id)).orderBy(desc(coCallReports.submittedAt)),
    db.select().from(coFollowUps).where(eq(coFollowUps.businessId, id)).orderBy(desc(coFollowUps.dueAt)),
    db.select().from(coCorrections).where(eq(coCorrections.businessId, id)).orderBy(desc(coCorrections.createdAt)),
    db.query.coPromotions.findFirst({ where: eq(coPromotions.businessId, id) }),
    db.query.coDeliveries.findFirst({ where: eq(coDeliveries.businessId, id) }),
    b.assignedTo ? db.query.coEmployees.findFirst({ where: and(eq(coEmployees.id, b.assignedTo)) }) : null,
  ]);
  const F = ([k, l, v]: [string, string, string | null]) => <label key={k} className="col g4 xs">{l}<input className="field" name={k} defaultValue={v ?? ""} /></label>;
  const show = (o: unknown) => Object.entries((o ?? {}) as Record<string, unknown>).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${String(v)}`).join(" · ") || "—";
  return (
    <CoShell active="businesses" title={b.name} campaign={campaign} campaigns={campaigns} back="/admin/co/businesses">
      <Link className="link xs" href="/admin/co/businesses">← Business Directory</Link>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card col g8">
          <span className="b">{b.name} <span className="xs muted">{b.businessId}</span></span>
          <span className="small">{fullAddress(b) || "No address"}</span>
          <span className="small">{b.phone ?? "No phone"}{b.storeHours ? ` · Hours: ${b.storeHours}` : ""}</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className={`tag ${b.participation === "confirmed" ? "ok" : ""}`}>{PARTICIPATION[b.participation]}</span>
            <span className="tag">{OUTCOMES[b.lastOutcome]}</span><span className="tag">{VERIFY[b.verifyStatus] ?? b.verifyStatus}</span>
            {b.doNotContact && <span className="tag bad">Do not contact</span>}{b.closed && <span className="tag warn">Closed ({b.closed})</span>}
          </div>
          <span className="xs muted">Assigned to: {emp ? `${emp.employeeNo} ${emp.firstName} ${emp.lastName}` : "Unassigned"} · {b.attempts} logged attempt{b.attempts === 1 ? "" : "s"}</span>
          {b.confirmedAt && <span className="xs">Confirmed {tx(b.confirmedAt)}{b.confirmationNotes ? ` — ${b.confirmationNotes}` : ""}</span>}
          <details><summary className="xs link">Original imported record (never changed)</summary><p className="xs" style={{ overflowWrap: "anywhere" }}>{show(b.original)}</p></details>
        </section>
        <section className="card col g8">
          <span className="b">Status (admin only)</span>
          <ActionForm action={setBusinessStatus} submitLabel="Save status" buttonClass="btn sm">
            <input type="hidden" name="id" value={b.id} />
            <label className="col g4 xs">Participation<select className="field" name="participation" defaultValue={b.participation}>{Object.entries(PARTICIPATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="col g4 xs">Closed<select className="field" name="closed" defaultValue={b.closed ?? ""}><option value="">Open</option><option value="temporary">Temporarily closed</option><option value="permanent">Permanently closed</option></select></label>
            <label className="check small"><input type="checkbox" name="dnc" value="1" defaultChecked={b.doNotContact} /> Do not contact (left out of every future assignment)</label>
          </ActionForm>
          <span className="xs muted">Callers can never change a confirmed participant — only you can, here.</span>
        </section>
      </div>
      <section className="card col g8">
        <details><summary className="b link">Edit business details</summary>
          <ActionForm action={editBusiness} submitLabel="Save details">
            <input type="hidden" name="id" value={b.id} />
            <div className="grid2">{([["name", "Business name", b.name], ["category", "Category", b.category], ["street", "Street", b.street], ["suite", "Suite", b.suite], ["city", "City", b.city], ["state", "State", b.state], ["zip", "ZIP", b.zip], ["county", "County", b.county], ["phone", "Phone", b.phone], ["altPhone", "Other phone", b.altPhone], ["ownerName", "Owner", b.ownerName], ["contactPerson", "Contact person", b.contactPerson], ["email", "Email", b.email], ["website", "Website", b.website], ["instagram", "Instagram", b.instagram], ["facebook", "Facebook", b.facebook], ["storeHours", "Store hours", b.storeHours]] as [string, string, string | null][]).map(F)}</div>
            <label className="col g4 xs">Internal notes (never public)<textarea className="field" name="notes" rows={3} defaultValue={b.notes ?? ""} /></label>
          </ActionForm>
        </details>
      </section>
      {corr.length > 0 && (
        <section className="card col g8"><span className="b">Changes</span>
          {corr.map((k) => (
            <div key={k.id} className="col g4" style={{ borderTop: "1px solid #242427", paddingTop: 8 }}>
              <span className="xs">{k.kind.replace(/_/g, " ")} · {k.status} · {tx(k.createdAt)}{k.reason ? ` — “${k.reason}”` : ""}</span>
              <span className="xs muted" style={{ overflowWrap: "anywhere" }}>Before: {show(k.before)}</span>
              <span className="xs" style={{ overflowWrap: "anywhere" }}>After: {show(k.after)}</span>
              {k.status === "pending" && <div className="row" style={{ gap: 6 }}>
                <form action={reviewCorrection}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="decision" value="accept" /><button className="btn sm">Accept</button></form>
                <form action={reviewCorrection}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="decision" value="reject" /><button className="btn ghost sm">Reject</button></form>
              </div>}
            </div>
          ))}
        </section>
      )}
      <section className="card col g8"><span className="b">Follow-ups</span>
        {fus.length ? fus.map((f) => (
          <div key={f.id} className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <span className="xs">{tx(f.dueAt)} Texas Central Time · {f.status}{f.priority === "high" ? " · high priority" : ""}{f.reason ? ` — ${f.reason}` : ""}</span>
            {f.status === "scheduled" && <div className="row" style={{ gap: 6 }}>
              <form action={followUpAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="act" value="complete" /><button className="btn ghost sm">Mark done</button></form>
              <form action={followUpAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="act" value="cancel" /><button className="btn ghost sm">Cancel</button></form>
            </div>}
          </div>
        )) : <span className="xs muted">None.</span>}
      </section>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card col g4"><span className="b">Promotion</span><span className="small">{promo ? PROMO_STATUS[promo.status] : PROMO_STATUS.not_authorized}</span>{promo && <Link className="link xs" href="/admin/co/promotion">Open Business Promotion →</Link>}</section>
        <section className="card col g4"><span className="b">Materials</span><span className="small">{del ? `${DELIVERY[del.status]} · ${REMOVAL[del.removalStatus]}` : "No delivery (not confirmed)"}</span>{del && <Link className="link xs" href="/admin/co/deliveries">Open Material Deliveries →</Link>}</section>
      </div>
      <section className="card col g8"><span className="b">Call history ({reports.length})</span>
        {reports.length ? reports.map((r) => <ReportCard key={r.id} r={r} />) : <span className="xs muted">No calls logged yet.</span>}
        <span className="xs muted">Call details are reported by the employee — Nearest has no phone service connected, so calls aren&apos;t recorded or verified.</span>
      </section>
    </CoShell>
  );
}
