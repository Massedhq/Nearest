import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { employeesFor } from "@/lib/co/admin";
import { CoShell } from "@/components/co/CoShell";
import { followUpAction } from "@/app/admin/co-actions";

export const metadata = { title: "Follow-ups" };
export const dynamic = "force-dynamic";
const tx = (v: unknown) => new Date(String(v)).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function FollowUps({ searchParams }: { searchParams: Promise<{ show?: string; employee?: string }> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams;
  const show = ["overdue", "today", "upcoming", "done", "all"].includes(sp.show ?? "") ? sp.show! : "open";
  const emp = /^[0-9a-f-]{36}$/i.test(sp.employee ?? "") ? sp.employee! : "";
  const today = sql`(date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago')`;
  const cond = { open: sql`and f.status = 'scheduled'`, overdue: sql`and f.status = 'scheduled' and f.due_at < now()`, today: sql`and f.status = 'scheduled' and f.due_at >= ${today} and f.due_at < ${today} + interval '1 day'`,
    upcoming: sql`and f.status = 'scheduled' and f.due_at >= now()`, done: sql`and f.status in ('completed','cancelled','rescheduled')`, all: sql`` }[show]!;
  const [emps, res] = await Promise.all([employeesFor(c.id), db.execute(sql`select f.*, b.name, b.city, b.phone bphone, e.employee_no, e.first_name from co_follow_ups f join co_businesses b on b.id = f.business_id
    left join co_employees e on e.id = f.employee_id where f.campaign_id = ${c.id} ${cond} ${emp ? sql`and f.employee_id = ${emp}` : sql``} order by f.due_at limit 500`)]);
  const rows = res.rows as Record<string, unknown>[];
  const tab = (k: string, l: string) => <Link key={k} className={`chip${show === k ? " on" : ""}`} href={`/admin/co/follow-ups?show=${k}${emp ? `&employee=${emp}` : ""}`}>{l}</Link>;
  return (
    <CoShell active="follow-ups" title="Follow-ups" campaign={c} campaigns={campaigns} back="/admin/co/follow-ups">
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>{tab("open", "All open")}{tab("overdue", "Overdue")}{tab("today", "Due today")}{tab("upcoming", "Upcoming")}{tab("done", "Closed")}{tab("all", "Everything")}
        <form method="get" className="row" style={{ gap: 6 }}><input type="hidden" name="show" value={show} /><select className="field" name="employee" defaultValue={emp}><option value="">Every employee</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select><button className="btn ghost sm">Show</button></form>
        <a className="link xs" href="/api/admin/co/export?type=followups">Pending (CSV)</a><a className="link xs" href="/api/admin/co/export?type=overdue">Overdue (CSV)</a>
      </div>
      <section className="card col g8">
        <span className="xs muted">All times Texas Central Time. Reassigning moves the business (and its follow-ups) to that employee&apos;s list.</span>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Due</th><th>Business</th><th>Who to ask for</th><th>Reason</th><th>Employee</th><th>Status</th><th>Change</th></tr></thead><tbody>
          {rows.map((f) => {
            const overdue = f.status === "scheduled" && new Date(String(f.due_at)) < new Date();
            return (
              <tr key={String(f.id)}>
                <td className="xs">{tx(f.due_at)}{f.priority === "high" && <div><span className="tag warn">High</span></div>}</td>
                <td><Link className="link" href={`/admin/co/businesses/${f.business_id}`}>{String(f.name)}</Link><div className="xs muted">{String(f.city ?? "")} · {String(f.phone ?? f.bphone ?? "")}</div></td>
                <td className="xs">{String(f.contact ?? "")}</td><td className="xs" style={{ maxWidth: 220 }}>{String(f.reason ?? "")}</td>
                <td className="xs">{f.employee_no ? `${f.employee_no} ${f.first_name}` : "—"}</td>
                <td><span className={`tag ${overdue ? "bad" : ""}`}>{overdue ? "Overdue" : String(f.status)}</span></td>
                <td>{f.status === "scheduled" && <div className="col g4">
                  <div className="row" style={{ gap: 4 }}>
                    <form action={followUpAction}><input type="hidden" name="id" value={String(f.id)} /><input type="hidden" name="act" value="complete" /><button className="btn ghost sm">Done</button></form>
                    <form action={followUpAction}><input type="hidden" name="id" value={String(f.id)} /><input type="hidden" name="act" value="cancel" /><button className="btn ghost sm">Cancel</button></form>
                  </div>
                  <form action={followUpAction} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={String(f.id)} /><input type="hidden" name="act" value="reschedule" /><input className="field" type="date" name="date" required style={{ width: 140 }} /><input className="field" type="time" name="time" required style={{ width: 100 }} /><button className="btn ghost sm">Move</button></form>
                  <form action={followUpAction} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={String(f.id)} /><input type="hidden" name="act" value="reassign" /><select className="field" name="to" defaultValue=""><option value="">Unassign</option>{emps.filter((e) => e.status === "active").map((e) => <option key={e.id} value={e.id}>{e.employeeNo} {e.firstName}</option>)}</select><button className="btn ghost sm">Reassign</button></form>
                </div>}</td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={7} className="muted">Nothing here.</td></tr>}
        </tbody></table></div>
      </section>
    </CoShell>
  );
}
