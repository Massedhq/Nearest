import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveDelivery } from "@/app/admin/co-actions";
import { DELIVERY, REMOVAL, fullAddress } from "@/lib/co/constants";

export const metadata = { title: "Material Deliveries" };
export const dynamic = "force-dynamic";

export default async function Deliveries({ searchParams }: { searchParams: Promise<{ status?: string; city?: string }> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams;
  const st = DELIVERY[sp.status ?? ""] || REMOVAL[sp.status ?? ""] ? sp.status! : "";
  const city = (sp.city ?? "").slice(0, 80);
  const rows = (await db.execute(sql`select d.*, b.name, b.street bstreet, b.suite, b.city, b.state, b.zip, b.phone, b.store_hours, b.contact_person, b.owner_name, b.business_id bid_text,
      (select r.placement_details from co_call_reports r where r.id = b.confirmed_report_id) pd
    from co_deliveries d join co_businesses b on b.id = d.business_id where d.campaign_id = ${c.id}
    ${st ? (DELIVERY[st] ? sql`and d.status = ${st}` : sql`and d.removal_status = ${st}`) : sql``} ${city ? sql`and lower(b.city) = lower(${city})` : sql``}
    order by b.city, d.scheduled_date nulls last, b.name`)).rows as Record<string, unknown>[];
  const byCity = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) { const k = String(r.city ?? "No city"); byCity.set(k, [...(byCity.get(k) ?? []), r]); }
  return (
    <CoShell active="deliveries" title="Material Deliveries" campaign={c} campaigns={campaigns} back="/admin/co/deliveries">
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <Link className={`chip${!st ? " on" : ""}`} href="/admin/co/deliveries">Everything</Link>
        {Object.entries(DELIVERY).map(([k, l]) => <Link key={k} className={`chip${st === k ? " on" : ""}`} href={`/admin/co/deliveries?status=${k}`}>{l}</Link>)}
        {Object.entries(REMOVAL).filter(([k]) => k !== "active").map(([k, l]) => <Link key={k} className={`chip${st === k ? " on" : ""}`} href={`/admin/co/deliveries?status=${k}`}>{l}</Link>)}
      </div>
      <div className="row" style={{ gap: 12 }}><a className="link xs" href="/api/admin/co/export?type=deliveries">Delivery list (CSV)</a><a className="link xs" href="/api/admin/co/export?type=removals">Removal list (CSV)</a></div>
      <p className="xs muted" style={{ margin: 0 }}>Every confirmed participant gets a delivery row. Callers don&apos;t set drop-off days — they confirm the address and store hours; you schedule here.</p>
      {[...byCity.entries()].map(([cityName, list]) => (
        <section key={cityName} className="card col g8">
          <span className="b">{cityName} <span className="xs muted">· {list.length}</span></span>
          {list.map((d) => {
            const pd = (d.pd ?? {}) as Record<string, string>;
            return (
              <details key={String(d.id)} style={{ borderTop: "1px solid #242427", paddingTop: 8 }}>
                <summary className="row" style={{ justifyContent: "space-between", cursor: "pointer", flexWrap: "wrap" }}>
                  <span className="small"><b>{String(d.name)}</b> <span className="xs muted">{fullAddress({ street: d.bstreet as string, suite: d.suite as string, city: d.city as string, state: d.state as string, zip: d.zip as string })}</span></span>
                  <span className="row" style={{ gap: 6 }}><span className="tag">{DELIVERY[String(d.status)]}</span>{d.removal_status !== "active" && <span className="tag warn">{REMOVAL[String(d.removal_status)]}</span>}{d.scheduled_date ? <span className="xs">{String(d.scheduled_date)} {String(d.scheduled_time ?? "")}</span> : null}</span>
                </summary>
                <p className="xs" style={{ margin: "6px 0" }}>{String(d.phone ?? "")}{d.store_hours ? ` · Hours: ${d.store_hours}` : ""}{d.contact_person || d.owner_name ? ` · Contact: ${d.contact_person ?? d.owner_name}` : ""}{Object.values(pd).filter(Boolean).length ? ` · Placement: ${Object.values(pd).filter(Boolean).join(", ")}` : ""}</p>
                <ActionForm action={saveDelivery} submitLabel="Save" buttonClass="btn sm">
                  <input type="hidden" name="id" value={String(d.id)} />
                  <div className="grid2">
                    <label className="col g4 xs">Delivery status<select className="field" name="status" defaultValue={String(d.status)}>{Object.entries(DELIVERY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <label className="col g4 xs">Removal status<select className="field" name="removalStatus" defaultValue={String(d.removal_status)}>{Object.entries(REMOVAL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <label className="col g4 xs">Delivery date<input className="field" type="date" name="scheduledDate" defaultValue={String(d.scheduled_date ?? "")} /></label>
                    <label className="col g4 xs">Time (Texas Central)<input className="field" type="time" name="scheduledTime" defaultValue={String(d.scheduled_time ?? "")} /></label>
                    <label className="col g4 xs">Delivered by<input className="field" name="assignedTo" defaultValue={String(d.assigned_to ?? "")} /></label>
                    <label className="col g4 xs">Placement confirmation<input className="field" name="placementConfirmation" defaultValue={String(d.placement_confirmation ?? "")} /></label>
                    <label className="col g4 xs">Photo link (https)<input className="field" name="photoUrl" defaultValue={String(d.photo_url ?? "")} /></label>
                    <label className="col g4 xs">Removal date<input className="field" type="date" name="removalDate" defaultValue={String(d.removal_date ?? "")} /></label>
                  </div>
                  <label className="col g4 xs">Removal instructions<input className="field" name="removalInstructions" defaultValue={String(d.removal_instructions ?? "")} /></label>
                  <label className="col g4 xs">Notes<textarea className="field" name="notes" rows={2} defaultValue={String(d.notes ?? "")} /></label>
                </ActionForm>
              </details>
            );
          })}
        </section>
      ))}
      {!rows.length && <p className="muted small">No deliveries yet — they appear when a business is confirmed.</p>}
    </CoShell>
  );
}
