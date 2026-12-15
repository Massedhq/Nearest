import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { repCond, readFilters, filterQuery, employeesFor, placesFor } from "@/lib/co/admin";
import { CoShell, CoFilters } from "@/components/co/CoShell";
import { OUTCOMES, POSITIONS, PLACEMENT, PROMO_ANSWER } from "@/lib/co/constants";

export const metadata = { title: "Call Logs" };
export const dynamic = "force-dynamic";
const PER = 100;

export default async function Calls({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams; const f = readFilters(sp);
  const page = Math.max(1, parseInt(String(sp.page ?? "1"), 10) || 1);
  const area: ReturnType<typeof sql>[] = [];
  if (f.city) area.push(sql`and lower(b.city) = lower(${f.city})`);
  if (f.zip) area.push(sql`and b.zip = ${f.zip}`);
  if (f.county) area.push(sql`and lower(b.county) = lower(${f.county})`);
  const where = sql`r.campaign_id = ${c.id} ${repCond(f)} ${sql.join(area, sql` `)}`;
  const [emps, places, cnt, rows] = await Promise.all([employeesFor(c.id), placesFor(c.id),
    db.execute(sql`select count(*) n from co_call_reports r join co_businesses b on b.id = r.business_id where ${where}`),
    db.execute(sql`select r.*, b.name, b.city, b.id bid from co_call_reports r join co_businesses b on b.id = r.business_id where ${where} order by r.submitted_at desc limit ${PER} offset ${(page - 1) * PER}`)]);
  const total = Number((cnt.rows[0] as { n: number }).n);
  const list = rows.rows as Record<string, unknown>[];
  const tx = (v: unknown) => new Date(String(v)).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <CoShell active="calls" title="Call Logs" campaign={c} campaigns={campaigns} back="/admin/co/calls">
      <CoFilters action="/admin/co/calls" f={f} employees={emps} places={places} show={["employee", "city", "zip", "county", "from", "to", "outcome"]} />
      <section className="card col g8">
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}><span className="b">{total} call report{total === 1 ? "" : "s"}</span>
          <span className="row" style={{ gap: 10 }}><a className="link xs" href={`/api/admin/co/export?type=calls&${filterQuery(f)}`}>Call logs (CSV)</a><a className="link xs" href={`/api/admin/co/export?type=history&${filterQuery(f)}`}>Conversation history (CSV)</a></span></div>
        <p className="xs muted" style={{ margin: 0 }}>Times are Texas Central Time. Calls are logged by the employee — no phone service is connected, so nothing here is a recording or a verified phone record.</p>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>When</th><th>Employee</th><th>Business</th><th>Outcome</th><th>Spoke with</th><th>Materials</th><th>Promotion</th><th>Call back</th><th>Notes</th></tr></thead><tbody>
          {list.map((r) => (
            <tr key={String(r.id)}>
              <td className="xs">{tx(r.submitted_at)}<div className="muted">{String(r.report_no)}</div></td><td className="xs">{String(r.employee_name)}</td>
              <td><Link className="link" href={`/admin/co/businesses/${r.bid}`}>{String(r.name)}</Link><div className="xs muted">{String(r.city ?? "")}</div></td>
              <td className="xs">{OUTCOMES[String(r.outcome)]}{r.skipped ? " (skipped)" : ""}</td>
              <td className="xs">{String(r.contact_name ?? "")}{r.contact_position ? ` (${POSITIONS[String(r.contact_position)] ?? r.contact_position})` : ""}</td>
              <td className="xs">{PLACEMENT[String(r.placement)]}</td><td className="xs">{PROMO_ANSWER[String(r.promo)]}</td>
              <td className="xs">{r.callback_at ? tx(r.callback_at) : ""}</td>
              <td className="xs" style={{ maxWidth: 280, overflowWrap: "anywhere" }}>{String(r.notes ?? "")}</td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={9} className="muted">No call reports match.</td></tr>}
        </tbody></table></div>
        {total > PER && <div className="row" style={{ gap: 10 }}>{page > 1 && <Link className="link xs" href={`/admin/co/calls?${filterQuery(f, { page: String(page - 1) })}`}>← Previous</Link>}<span className="xs muted">Page {page} of {Math.ceil(total / PER)}</span>{page * PER < total && <Link className="link xs" href={`/admin/co/calls?${filterQuery(f, { page: String(page + 1) })}`}>Next →</Link>}</div>}
      </section>
    </CoShell>
  );
}
