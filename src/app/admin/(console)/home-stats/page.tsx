import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { homeReport } from "@/lib/home-stats";
import { homeDesign, HOME_DESIGN_LABEL } from "@/lib/home-supporters";

export const metadata = { title: "Home page results" };
export const dynamic = "force-dynamic";

const DOOR_LABEL: Record<string, string> = { student: "I am a student", public: "I am not a student", pro: "I am a professional" };
const VARIANT_LABEL: Record<string, string> = HOME_DESIGN_LABEL;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

/** Home page analytics (first-party): visitors, which door they picked, who finished signing up, and what happened next. */
export default async function HomeStats({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const [r, live] = await Promise.all([homeReport(days), homeDesign()]);
  return (
    <>
      <AdminHead eyebrow="Overview" title="Home page results" />
      <p className="small muted">Counted on Nearest itself — no ad trackers. A visitor is one browser. &quot;Finished signing up&quot; means that browser created an account after visiting. The design showing now: <b>{VARIANT_LABEL[live]}</b> (switch it in Admin → Home Page → Page designs).</p>
      <div className="row" style={{ gap: 8 }}>
        {[7, 30, 90].map((d) => <Link key={d} className={`chip ${d === days ? "on" : ""}`} href={`/admin/home-stats?days=${d}`}>Last {d} days</Link>)}
      </div>
      <div className="kpis k4">
        <div className="card" style={{ gap: 4 }}><span className="xs muted">Home page visits</span><span className="stat">{r.pageViews.toLocaleString()}</span></div>
      </div>
      {!r.byVariant.length && <div className="card small">No visits counted yet.</div>}
      {r.byVariant.map((v) => (
        <div key={v.variant} className="card" style={{ gap: 8 }}>
          <b>{VARIANT_LABEL[v.variant] ?? v.variant}</b>
          <div className="tbl-wrap"><table className="tbl">
            <tbody>
              <tr><td>Visitors</td><td>{v.visitors.toLocaleString()}</td><td /></tr>
              <tr><td>Picked a door</td><td>{v.picked.toLocaleString()}</td><td className="muted">{pct(v.picked, v.visitors)} of visitors</td></tr>
              {(["student", "public", "pro"] as const).map((d) => {
                const n = r.picks.find((p) => p.variant === v.variant && p.door === d)?.n ?? 0;
                return <tr key={d}><td style={{ paddingLeft: 18 }}>{DOOR_LABEL[d]}</td><td>{n.toLocaleString()}</td><td className="muted">{pct(n, v.picked)} of picks</td></tr>;
              })}
              <tr><td>Finished signing up</td><td>{v.registered.toLocaleString()}</td><td className="muted">{pct(v.registered, v.picked)} of picks</td></tr>
              <tr><td>Picked a door but didn&apos;t finish (24 h+)</td><td>{v.abandoned.toLocaleString()}</td><td className="muted">{pct(v.abandoned, v.picked)} of picks</td></tr>
              <tr><td>Sign-ups that came through a referral link</td><td>{v.referred.toLocaleString()}</td><td className="muted">share, rep or Growth Partner link</td></tr>
              <tr><td>Finished a first booking</td><td>{v.booked.toLocaleString()}</td><td className="muted">{pct(v.booked, v.registered)} of sign-ups</td></tr>
            </tbody>
          </table></div>
        </div>
      ))}
    </>
  );
}
