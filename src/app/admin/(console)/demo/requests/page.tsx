import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { demoRequestsList } from "@/lib/demo";
import { setDemoRequestStatus } from "@/app/admin/demo-actions";
import { TZ } from "@/lib/time";

export const metadata = { title: "Demo service requests" };
export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { new: "New", contacted: "Contacted", closed: "Closed" };

/** Every "Request This Service" sent from a sample profile — real interest to recruit for. */
export default async function DemoRequests({ searchParams }: { searchParams: Promise<{ status?: string; msg?: string }> }) {
  await requireAdmin();
  const q = await searchParams;
  const rows = await demoRequestsList({ status: q.status });
  const back = `/admin/demo/requests${q.status ? `?status=${q.status}` : ""}`;
  const byService = new Map<string, number>();
  for (const r of rows) byService.set(`${r.serviceName}${r.cityName ? ` · ${r.cityName}` : ""}`, (byService.get(`${r.serviceName}${r.cityName ? ` · ${r.cityName}` : ""}`) ?? 0) + 1);
  return (
    <>
      <AdminHead eyebrow="Marketplace Demo Profiles" title="Service requests" right={<span className="row" style={{ gap: 10 }}><a className="btn ghost sm" style={{ width: "auto" }} href={`/api/admin/demo/requests${q.status ? `?status=${q.status}` : ""}`}>Download CSV</a><Link className="link small" href="/admin/demo">← Demo profiles</Link></span>} />
      {q.msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{q.msg}</span></div>}
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {[["", "All"], ["new", "New"], ["contacted", "Contacted"], ["closed", "Closed"]].map(([v, l]) => <Link key={v} className={`chip${(q.status ?? "") === v ? " on" : ""}`} href={v ? `/admin/demo/requests?status=${v}` : "/admin/demo/requests"}>{l}</Link>)}
      </div>
      {byService.size > 0 && (
        <div className="card" style={{ gap: 0, marginBottom: 14 }}>
          <span className="eyebrow" style={{ paddingBottom: 6 }}>Most requested</span>
          {[...byService.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => <div key={k} className="row between small" style={{ padding: "6px 0", borderTop: "1px solid #1C1C1F" }}><span>{k}</span><b>{n}</b></div>)}
        </div>
      )}
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>When</th><th>Service</th><th>From the sample profile</th><th>Who</th><th>Note</th><th>Status</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="empty">No requests yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="small" style={{ whiteSpace: "nowrap" }}>{r.createdAt.toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                <td className="small"><b>{r.serviceName}</b><br /><span className="xs muted">{[r.categoryName, r.cityName].filter(Boolean).join(" · ")}</span></td>
                <td className="small">{r.demoId ? <Link className="link xs" href={`/admin/demo/${r.demoId}`}>{r.demoName}</Link> : <span className="muted">{r.demoName} (deleted)</span>}</td>
                <td className="small">{r.name}<br /><a className="link xs" href={`mailto:${r.email}`}>{r.email}</a>{r.userId ? <span className="xs muted"> · has an account</span> : null}</td>
                <td className="small" style={{ maxWidth: 220, whiteSpace: "normal" }}>{r.note ?? "—"}</td>
                <td className="small">
                  <form action={setDemoRequestStatus} className="row" style={{ gap: 6 }}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} />
                    <select name="status" defaultValue={r.status}>{Object.entries(LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <button className="link xs">Save</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
