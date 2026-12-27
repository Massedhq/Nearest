import { currentHubEmployee } from "@/lib/hub/auth";
import { hubCounts, readFilters } from "@/lib/hub/data";
import { SchoolList, TeamFeed } from "@/components/hub/HubViews";
import { HubLogin } from "./LoginForm";
import { HubHeader } from "./HubHeader";

export const dynamic = "force-dynamic";

/** Nearest Hub — Counselors Outreach Corner (2026-12-27): sign in with an access number, then the schools list. */
export default async function Hub({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const e = await currentHubEmployee();
  if (!e) return <HubLogin />;
  const sp = await searchParams;
  const c = await hubCounts();
  const deleted = typeof sp.deleted === "string" ? sp.deleted : "";
  return (
    <>
      <HubHeader name={`${e.firstName} ${e.lastName}`.trim()} no={e.employeeNo} />
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="banner">
          <div className="k">COUNSELORS OUTREACH CORNER</div>
          <h2>Hi {e.firstName}.</h2>
          <div>Add each high school, college and trade school you reach: the counselor&apos;s name, title, phone, email, the days they&apos;re in and their office hours. A school with one complete counselor is ready to contact.</div>
        </div>
        <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
          {[["Schools", c.total], ["Ready to contact", c.ready], ["Collecting info", c.collecting], ["People on file", c.people]].map(([l, n]) => (
            <div key={l as string} className="stat"><div className="n">{n}</div><div className="xs muted">{l}</div></div>
          ))}
        </div>
        {deleted && <p className="ok" role="status" style={{ margin: 0 }}>{deleted} was deleted.</p>}
        <TeamFeed base="/hub" />
        <SchoolList base="/hub" f={readFilters(sp)} />
      </div>
    </>
  );
}
