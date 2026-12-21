import Link from "next/link";
import { coPage } from "@/lib/co/page";
import { readFilters, employeesFor } from "@/lib/co/admin";
import { buildExport } from "@/lib/co/exports";
import { CoShell } from "@/components/co/CoShell";

export const metadata = { title: "Assignment list" };
export const dynamic = "force-dynamic";

/** The assignment lists open as a page inside Nearest (owner, 2026-12-21) — the CSV stays as an optional download. */
const LISTS: Record<string, string> = { trial: "First-day trial assignments", unassigned: "Unassigned businesses", completed: "Completed assignments", employee: "Assignments" };
const SHOW = ["Business name", "Street address", "City", "ZIP", "Phone", "Assigned employee", "Participation", "Last outcome", "Call attempts (employee-reported)", "Last call"];

export default async function AssignmentList({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { campaign: c, campaigns } = await coPage();
  const type = LISTS[sp.type ?? ""] ? sp.type! : "unassigned";
  const f = readFilters(sp);
  const emps = await employeesFor(c.id);
  const who = type === "employee" && f.employee ? emps.find((e) => e.id === f.employee) : null;
  const out = await buildExport(type, c.id, f, { trialLimit: c.trialLimit });
  const idx = out ? SHOW.map((h) => out.header.indexOf(h)).filter((i) => i >= 0) : [];
  const cols = idx.length ? idx : out?.header.map((_, i) => i) ?? [];
  const title = who ? `${who.firstName}'s list` : LISTS[type];
  const qs = new URLSearchParams(Object.entries({ ...f, type }).filter(([, v]) => !!v) as [string, string][]).toString();
  return (
    <CoShell active="assignments" title={title} campaign={c} campaigns={campaigns} back="/admin/co/assignments">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <Link className="link xs" href="/admin/co/assignments">← Call Assignments</Link>
        <a className="link xs" href={`/api/admin/co/export?${qs}`}>Download as a spreadsheet (CSV)</a>
      </div>
      <section className="card col g8">
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          <span className="b">{title}</span><span className="tag">{out?.rows.length ?? 0} {out?.rows.length === 1 ? "business" : "businesses"}</span>
        </div>
        <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
          {Object.entries(LISTS).filter(([k]) => k !== "employee").map(([k, l]) => <Link key={k} className={`chip${k === type && !who ? " on" : ""}`} href={`/admin/co/assignments/view?type=${k}`}>{l}</Link>)}
          {emps.map((e) => <Link key={e.id} className={`chip${who?.id === e.id ? " on" : ""}`} href={`/admin/co/assignments/view?type=employee&employee=${e.id}`}>{e.firstName}&apos;s list</Link>)}
        </div>
        {!out?.rows.length ? <p className="small muted" style={{ margin: 0 }}>Nothing on this list right now.</p> : (
          <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>#</th>{cols.map((i) => <th key={i}>{out.header[i]}</th>)}</tr></thead><tbody>
            {out.rows.map((r, n) => <tr key={n}><td className="xs muted">{n + 1}</td>{cols.map((i) => <td key={i} className={i === cols[0] ? "b" : "xs"}>{r[i] == null || r[i] === "" ? "—" : String(r[i])}</td>)}</tr>)}
          </tbody></table></div>
        )}
      </section>
    </CoShell>
  );
}
