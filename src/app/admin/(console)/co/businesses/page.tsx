import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { bizWhere, readFilters, filterQuery, employeesFor, placesFor } from "@/lib/co/admin";
import { CoShell, CoFilters } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { SelectAll } from "@/components/co/SelectAll";
import { moveSelected, reviewCorrection } from "@/app/admin/co-actions";
import { OUTCOMES, PARTICIPATION, fullAddress } from "@/lib/co/constants";

export const metadata = { title: "Business Directory" };
export const dynamic = "force-dynamic";
const PER = 100;

const KIND: Record<string, string> = { correction: "Address / details correction", different_location: "Different location", closed: "Reported closed", participation_change: "Confirmed participant — caller reported a change", promo_change: "Promotion permission changed" };

export default async function Businesses({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams;
  const f = readFilters(sp);
  const q = String(sp.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, parseInt(String(sp.page ?? "1"), 10) || 1);
  const where = q ? sql`${bizWhere(c.id, f)} and (b.name ilike ${"%" + q + "%"} or b.business_id ilike ${q + "%"} or b.phone_norm like ${"%" + q.replace(/\D/g, "") + "%"} or b.street ilike ${"%" + q + "%"})` : bizWhere(c.id, f);
  const [emps, places, countRes, rowsRes, corrRes] = await Promise.all([
    employeesFor(c.id), placesFor(c.id),
    db.execute(sql`select count(*) n from co_businesses b where ${where}`),
    db.execute(sql`select b.id, b.business_id, b.name, b.street, b.suite, b.city, b.state, b.zip, b.county, b.phone, b.participation, b.last_outcome, b.attempts, b.do_not_contact, b.closed, b.verify_status,
      e.employee_no, e.first_name from co_businesses b left join co_employees e on e.id = b.assigned_to where ${where}
      order by b.county nulls last, b.city, b.name limit ${PER} offset ${(page - 1) * PER}`),
    db.execute(sql`select k.id, k.kind, k.before, k.after, k.reason, k.created_at, b.id bid, b.name, e.first_name from co_corrections k join co_businesses b on b.id = k.business_id
      left join co_employees e on e.id = k.employee_id where k.status = 'pending' and b.campaign_id = ${c.id} order by k.created_at`),
  ]);
  const total = Number((countRes.rows[0] as { n: number }).n);
  const rows = rowsRes.rows as Record<string, string | number | boolean | null>[];
  const corr = corrRes.rows as Record<string, unknown>[];
  const show = (o: unknown) => Object.entries((o ?? {}) as Record<string, unknown>).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${String(v)}`).join(" · ") || "—";
  const qs = (p: number) => `/admin/co/businesses?${filterQuery(f, { ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <CoShell active="businesses" title="Business Directory" campaign={c} campaigns={campaigns} back="/admin/co/businesses">
      <CoFilters action="/admin/co/businesses" f={f} employees={emps} places={places} show={["employee", "city", "zip", "county", "outcome", "participation", "promo", "delivery"]}
        extra={<label className="col g4 xs">Search<input className="field" name="q" defaultValue={q} placeholder="Name, ID, phone, street" /></label>} />
      {corr.length > 0 && (
        <section id="review" className="card col g8">
          <span className="b">Changes from callers to review ({corr.length})</span>
          <p className="xs muted" style={{ margin: 0 }}>Corrections are already showing on the record; the imported original is always kept. Reject puts the earlier details back.</p>
          {corr.map((k) => (
            <div key={String(k.id)} className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", borderTop: "1px solid #242427", paddingTop: 8 }}>
              <div className="col g4" style={{ minWidth: 0, flex: 1 }}>
                <span className="small"><Link className="link" href={`/admin/co/businesses/${k.bid}`}>{String(k.name)}</Link> — {KIND[String(k.kind)] ?? String(k.kind)}{k.first_name ? ` · by ${k.first_name}` : ""}</span>
                <span className="xs muted" style={{ overflowWrap: "anywhere" }}>Before: {show(k.before)}</span>
                <span className="xs" style={{ overflowWrap: "anywhere" }}>After: {show(k.after)}{k.reason ? ` — “${String(k.reason)}”` : ""}</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <form action={reviewCorrection}><input type="hidden" name="id" value={String(k.id)} /><input type="hidden" name="decision" value="accept" /><button className="btn sm">Accept</button></form>
                <form action={reviewCorrection}><input type="hidden" name="id" value={String(k.id)} /><input type="hidden" name="decision" value="reject" /><button className="btn ghost sm">Reject</button></form>
              </div>
            </div>
          ))}
        </section>
      )}
      <section className="card col g8">
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <span className="b">{total} business{total === 1 ? "" : "es"}</span>
          <a className="link xs" href={`/api/admin/co/export?type=directory&${filterQuery(f)}`}>Download this list (CSV)</a>
        </div>
        <ActionForm action={moveSelected} submitLabel="Apply to ticked businesses" buttonClass="btn sm">
          <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th><SelectAll /></th><th>ID</th><th>Business</th><th>Address</th><th>Phone</th><th>Assigned</th><th>Last result</th><th>Participation</th></tr></thead><tbody>
            {rows.map((b) => (
              <tr key={String(b.id)}>
                <td><input type="checkbox" name="ids" value={String(b.id)} aria-label={`Select ${b.name}`} /></td>
                <td className="xs">{b.business_id}</td>
                <td><Link className="link" href={`/admin/co/businesses/${b.id}`}>{b.name}</Link>{b.do_not_contact && <span className="tag bad" style={{ marginLeft: 6 }}>Do not contact</span>}{b.closed && <span className="tag warn" style={{ marginLeft: 6 }}>Closed</span>}</td>
                <td className="xs">{fullAddress(b as never) || "—"}</td>
                <td className="xs">{b.phone ?? <span className="muted">none</span>}</td>
                <td className="xs">{b.employee_no ? `${b.employee_no} ${b.first_name}` : <span className="muted">Unassigned</span>}</td>
                <td className="xs">{OUTCOMES[String(b.last_outcome)]}{Number(b.attempts) ? ` (${b.attempts})` : ""}</td>
                <td><span className={`tag ${b.participation === "confirmed" ? "ok" : b.participation === "declined" ? "bad" : ""}`}>{PARTICIPATION[String(b.participation)]}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="muted">Nothing matches.</td></tr>}
          </tbody></table></div>
          <label className="col g4 xs" style={{ maxWidth: 320 }}>Assign ticked businesses to
            <select className="field" name="to" defaultValue=""><option value="">Nobody (remove assignment)</option>{emps.filter((e) => e.status === "active").map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName} {e.lastName}</option>)}</select>
          </label>
          <p className="xs muted" style={{ margin: 0 }}>Each business belongs to one caller at a time. Confirmed, closed and do-not-contact businesses are skipped. Their call history and follow-ups move with them.</p>
        </ActionForm>
        {total > PER && <div className="row" style={{ gap: 10 }}>{page > 1 && <Link className="link xs" href={qs(page - 1)}>← Previous</Link>}<span className="xs muted">Page {page} of {Math.ceil(total / PER)}</span>{page * PER < total && <Link className="link xs" href={qs(page + 1)}>Next →</Link>}</div>}
      </section>
    </CoShell>
  );
}
