import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { CopyText } from "@/components/CopyText";
import { requireAdmin } from "@/lib/admin";
import { hubCounts, readFilters } from "@/lib/hub/data";
import { SchoolList, TeamFeed } from "@/components/hub/HubViews";
import { SITE_URL } from "@/lib/public/site";

export const metadata = { title: "Counselors Outreach Corner" };
export const dynamic = "force-dynamic";

/** Counselors Outreach Corner (2026-12-27, owner): the schools and counselors the Hub team collects, for owners. */
export default async function HubAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const c = await hubCounts();
  const link = `${SITE_URL}/hub`;
  const deleted = typeof sp.deleted === "string" ? sp.deleted : "";
  return (
    <>
      <AdminHead eyebrow="Counselors Outreach Corner" title="Schools & counselors" right={<a className="btn sm ghost" href="/api/admin/hub/export">Download spreadsheet</a>} />
      <div className="co" style={{ minHeight: 0, borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card">
          <h3>The Hub link for your employees</h3>
          <div className="row"><span className="b">{link}</span><CopyText text={link} label="Copy link" /><Link className="btn ghost sm" href="/admin/hub/employees">Hub employees →</Link></div>
          <p className="sm muted" style={{ margin: 0 }}>Employees open it, type their access number and tap <b>Save to my phone</b> — it shows on their home screen as <b>Nearest Hub</b>. You can also work here yourself: everything they can do, you can do on this page.</p>
        </div>
        <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
          {[["Schools", c.total], ["Ready to contact", c.ready], ["Collecting info", c.collecting], ["Not interested", c.notInterested], ["People on file", c.people]].map(([l, n]) => (
            <div key={l as string} className="stat"><div className="n">{n}</div><div className="xs muted">{l}</div></div>
          ))}
        </div>
        {deleted && <p className="ok" role="status" style={{ margin: 0 }}>{deleted} was deleted.</p>}
        <TeamFeed base="/admin/hub" />
        <SchoolList base="/admin/hub" f={readFilters(sp)} />
      </div>
    </>
  );
}
