import Link from "next/link";
import { requireEmployee } from "@/lib/co/auth";
import { myFollowUps } from "@/lib/co/work";
import { CoHeader } from "../Header";

export const dynamic = "force-dynamic";

export default async function FollowUps() {
  const v = await requireEmployee();
  const e = v.employee;
  const list = await myFollowUps(e.id);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(d);
  const groups = [
    { label: "Overdue", tone: "bad", rows: list.filter((f) => f.dueAt.getTime() < Date.now()) },
    { label: "Due today", tone: "warn", rows: list.filter((f) => f.dueAt.getTime() >= Date.now() && dayOf(f.dueAt) === today) },
    { label: "Upcoming", tone: "", rows: list.filter((f) => dayOf(f.dueAt) > today) },
  ];
  const fmt = (d: Date, tz: string) => d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <>
      <CoHeader name={`${e.firstName} ${e.lastName}`} no={e.employeeNo} owner={!!e.adminUserId} />
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h1 style={{ margin: 0 }}>Follow-ups</h1>
        <p className="muted" style={{ margin: 0 }}>Callback times are Texas (Central) time — the business&apos;s local time.{e.timeZone !== "America/Chicago" ? ` Your own time is shown underneath (${e.timeZone}).` : ""}</p>
        {!list.length && <div className="card"><p style={{ margin: 0 }}>No pending follow-ups.</p></div>}
        {groups.filter((g) => g.rows.length).map((g) => (
          <section key={g.label} className="card"><h3>{g.label} ({g.rows.length})</h3>
            <table className="t"><thead><tr><th>When (Texas)</th><th>Business</th><th>Contact</th><th>Reason</th><th /></tr></thead><tbody>
              {g.rows.map((f) => (
                <tr key={f.id}>
                  <td><span className={`pill ${g.tone}`}>{fmt(f.dueAt, "America/Chicago")}</span>{e.timeZone !== "America/Chicago" && <div className="xs muted">{fmt(f.dueAt, e.timeZone)} your time</div>}{f.priority === "high" && <div className="xs err">High priority</div>}</td>
                  <td><b>{f.name}</b><div className="xs muted">{f.city}</div></td>
                  <td>{f.contact ?? "—"}<div className="xs muted">{f.phone}</div></td>
                  <td className="sm">{f.reason}</td>
                  <td><Link className="btn" href={`/campaign-outreach?b=${f.businessId}`}>Open</Link></td>
                </tr>
              ))}
            </tbody></table>
          </section>
        ))}
      </div>
    </>
  );
}
