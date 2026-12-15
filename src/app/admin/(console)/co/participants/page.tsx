import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { bizWhere, readFilters, filterQuery, employeesFor, placesFor } from "@/lib/co/admin";
import { CoShell, CoFilters } from "@/components/co/CoShell";
import { DELIVERY, PROMO_STATUS, fullAddress } from "@/lib/co/constants";

export const metadata = { title: "Confirmed Participants" };
export const dynamic = "force-dynamic";

export default async function Participants({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams; const f = { ...readFilters(sp), participation: "confirmed" };
  const q = String(sp.q ?? "").trim().slice(0, 80);
  const sort = sp.sort === "date" ? sql`b.confirmed_at desc` : sp.sort === "name" ? sql`b.name` : sql`b.city, b.name`;
  const [emps, places, res] = await Promise.all([employeesFor(c.id), placesFor(c.id), db.execute(sql`select b.*, e.employee_no, e.first_name emp_first, d.status dstatus, p.status pstatus,
      (select r.contact_name || coalesce(' (' || r.contact_position || ')', '') from co_call_reports r where r.id = b.confirmed_report_id) confirmed_with,
      (select r.placement_details from co_call_reports r where r.id = b.confirmed_report_id) pd
    from co_businesses b left join co_employees e on e.id = b.confirmed_by left join co_deliveries d on d.business_id = b.id left join co_promotions p on p.business_id = b.id
    where ${bizWhere(c.id, f)} ${q ? sql`and b.name ilike ${"%" + q + "%"}` : sql``} order by ${sort}`)]);
  const rows = res.rows as Record<string, unknown>[];
  const tx = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "");
  return (
    <CoShell active="participants" title="Confirmed Participants" campaign={c} campaigns={campaigns} back="/admin/co/participants">
      <CoFilters action="/admin/co/participants" f={f} employees={emps} places={places} show={["employee", "city", "zip", "county", "promo", "delivery"]}
        extra={<><label className="col g4 xs">Search<input className="field" name="q" defaultValue={q} /></label><label className="col g4 xs">Sort<select className="field" name="sort" defaultValue={String(sp.sort ?? "")}><option value="">City</option><option value="date">Newest</option><option value="name">Name</option></select></label></>} />
      <section className="card col g8">
        <div className="row" style={{ justifyContent: "space-between" }}><span className="b">{rows.length} confirmed</span><a className="link xs" href={`/api/admin/co/export?type=participants&${filterQuery(f)}`}>Download (CSV)</a></div>
        <p className="xs muted" style={{ margin: 0 }}>Confirmed means the owner or an authorized representative agreed to place the materials. Interested businesses aren&apos;t listed here.</p>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Business</th><th>Address</th><th>Phone</th><th>Confirmed with</th><th>By</th><th>Date</th><th>Placement</th><th>Promotion</th><th>Delivery</th></tr></thead><tbody>
          {rows.map((b) => {
            const pd = (b.pd ?? {}) as Record<string, string>;
            return (
              <tr key={String(b.id)}>
                <td><Link className="link" href={`/admin/co/businesses/${b.id}`}>{String(b.name)}</Link><div className="xs muted">{String(b.business_id)}</div></td>
                <td className="xs">{fullAddress(b as never)}</td><td className="xs">{String(b.phone ?? "")}</td>
                <td className="xs">{String(b.confirmed_with ?? "")}</td><td className="xs">{b.employee_no ? `${b.employee_no} ${b.emp_first}` : "Admin"}</td>
                <td className="xs">{tx(b.confirmed_at)}</td><td className="xs">{Object.values(pd).filter(Boolean).join(" · ")}</td>
                <td className="xs">{PROMO_STATUS[String(b.pstatus ?? "not_authorized")]}</td><td className="xs">{DELIVERY[String(b.dstatus ?? "awaiting")]}</td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={9} className="muted">No confirmed participants yet.</td></tr>}
        </tbody></table></div>
      </section>
    </CoShell>
  );
}
