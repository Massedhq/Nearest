import Link from "next/link";
import { coPage } from "@/lib/co/page";
import { overview, cityReport, readFilters, filterQuery, employeesFor, placesFor } from "@/lib/co/admin";
import { CoShell, CoFilters } from "@/components/co/CoShell";
import { setCampaignStatus, workAsCaller } from "@/app/admin/co-actions";
import { CAMPAIGN_STATUS } from "@/lib/co/constants";

export const metadata = { title: "Campaign Overview" };
export const dynamic = "force-dynamic";

export default async function CoOverview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { campaign: c, campaigns } = await coPage();
  const f = readFilters(await searchParams);
  const [o, cities, emps, places] = await Promise.all([overview(c.id, f), cityReport(c.id, f), employeesFor(c.id), placesFor(c.id)]);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const cards: [string, number, string?][] = [
    ["Total imported businesses", o.total], ["Total valid businesses", o.valid, "Have a telephone number"], ["Unassigned businesses", o.unassigned, "Ready to hand out"],
    ["Assigned businesses", o.assigned], ["Unique businesses contacted", o.contacted, "Each business counted once"], ["Total logged call attempts", o.attempts, "Every saved report — employee-reported"],
    ["Remaining businesses", o.remaining, "Assigned, no report yet"], ["Owners / decision-makers reached", o.decisionMakers], ["Interested businesses", o.interested],
    ["Confirmed participants", o.confirmed], ["Declined businesses", o.declined], ["Pending follow-ups", o.pendingFollowUps], ["Overdue follow-ups", o.overdueFollowUps],
    ["Promotional permissions granted", o.promoGranted], ["Materials awaiting delivery", o.awaitingDelivery], ["Materials delivered", o.delivered], ["Materials removed", o.removed],
  ];
  return (
    <CoShell active="overview" title="Campaign Overview" campaign={c} campaigns={campaigns} back="/admin/co">
      <div className="card row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="col g4"><span className="b">{c.name}</span><span className="xs muted">{c.subtitle} · {CAMPAIGN_STATUS[c.status]}{c.startsOn ? ` · ${c.startsOn} → ${c.endsOn ?? "open"}` : ""}</span></div>
        <div className="row" style={{ gap: 6 }}>
          {(c.status === "draft" || c.status === "paused") && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="active" /><button className="btn sm">Activate campaign</button></form>}
          {c.status === "active" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="paused" /><button className="btn ghost sm">Pause campaign</button></form>}
          <form action={workAsCaller}><button className="btn sm" type="submit">Work the calling list myself</button></form>
          <Link className="btn ghost sm" href="/campaign-outreach" target="_blank">Employee login page ↗</Link>
        </div>
      </div>
      {c.status !== "active" && <p className="xs muted" style={{ margin: 0 }}>Callers can sign in, but can only save call reports while the campaign is Active.</p>}
      {o.pendingCorrections > 0 && <div className="card"><p className="small" style={{ margin: 0 }}><b>{o.pendingCorrections} change{o.pendingCorrections === 1 ? "" : "s"} from callers to review</b> (address corrections, new locations or status changes). <Link className="link" href="/admin/co/businesses#review">Review them →</Link></p></div>}
      <CoFilters action="/admin/co" f={f} employees={emps} places={places} />
      <div className="card col g8">
        <span className="xs muted">Progress</span>
        {[["Contacted", o.contacted, o.valid], ["Confirmed participants", o.confirmed, o.valid], ["Assigned", o.assigned, o.valid]].map(([l, a, b]) => (
          <div key={l as string} className="col g4"><span className="small">{l}: {a} of {b} valid businesses ({pct(a as number, b as number)}%)</span><span className="bar" style={{ display: "block" }}><i style={{ width: `${pct(a as number, b as number)}%` }} /></span></div>
        ))}
      </div>
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        {cards.map(([l, n, hint]) => <div key={l} className="card" style={{ gap: 4 }}><span className="xs muted">{l}</span><span className="stat">{n}</span>{hint && <span className="xs muted">{hint}</span>}</div>)}
      </div>
      <section className="card col g8">
        <div className="row" style={{ justifyContent: "space-between" }}><span className="b">City-by-city</span><a className="link xs" href={`/api/admin/co/export?type=cities&${filterQuery(f)}`}>Download CSV</a></div>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>City</th><th>County</th><th>Businesses</th><th>Assigned</th><th>Contacted</th><th>Interested</th><th>Confirmed</th><th>Declined</th><th>Follow-ups</th></tr></thead><tbody>
          {cities.map((r) => <tr key={r.city}><td><Link className="link" href={`/admin/co/businesses?city=${encodeURIComponent(r.city)}`}>{r.city}</Link></td><td>{r.county}</td><td>{r.total}</td><td>{r.assigned}</td><td>{r.contacted}</td><td>{r.interested}</td><td>{r.confirmed}</td><td>{r.declined}</td><td>{r.followUps}</td></tr>)}
          {!cities.length && <tr><td colSpan={9} className="muted">No businesses yet — import the directory in Import / Export.</td></tr>}
        </tbody></table></div>
      </section>
    </CoShell>
  );
}
