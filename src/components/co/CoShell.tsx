import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { pickCampaign } from "@/app/admin/co-pick-action";
import { CAMPAIGN_STATUS, OUTCOMES, PARTICIPATION, PROMO_STATUS, DELIVERY } from "@/lib/co/constants";

export const CO_TABS = [
  ["overview", "Overview", "/admin/co"], ["campaigns", "Campaigns", "/admin/co/campaigns"], ["businesses", "Business Directory", "/admin/co/businesses"],
  ["employees", "Employees", "/admin/co/employees"], ["assignments", "Assignments", "/admin/co/assignments"], ["calls", "Call Logs", "/admin/co/calls"],
  ["follow-ups", "Follow-ups", "/admin/co/follow-ups"], ["participants", "Confirmed", "/admin/co/participants"], ["promotion", "Promotion", "/admin/co/promotion"],
  ["deliveries", "Deliveries", "/admin/co/deliveries"], ["scripts", "Scripts", "/admin/co/scripts"], ["data", "Import / Export", "/admin/co/data"],
] as const;

type C = { id: string; name: string; status: string };
/** Campaign Outreach admin frame: title, campaign switcher, section tabs. */
export function CoShell({ active, title, campaign, campaigns, back, children }: { active: string; title: string; campaign: C; campaigns: C[]; back: string; children: React.ReactNode }) {
  return (
    <div className="col g16">
      <AdminHead eyebrow="Campaign Outreach" title={title} right={
        <form action={pickCampaign} className="row" style={{ gap: 6 }}>
          <input type="hidden" name="back" value={back} />
          <select name="c" defaultValue={campaign.id} aria-label="Campaign" className="field" style={{ minWidth: 220 }}>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} · {CAMPAIGN_STATUS[c.status]}</option>)}
          </select>
          <button className="btn ghost sm" type="submit">Switch</button>
        </form>
      } />
      <nav className="row" aria-label="Campaign Outreach sections" style={{ flexWrap: "wrap", gap: 6 }}>
        {CO_TABS.map(([k, l, h]) => <Link key={k} href={h} className={`chip${active === k ? " on" : ""}`} aria-current={active === k ? "page" : undefined}>{l}</Link>)}
      </nav>
      {children}
    </div>
  );
}

/** GET filter bar used by most pages. */
export function CoFilters({ action, f, employees, places, show = ["employee", "city", "zip", "county", "from", "to", "outcome", "participation", "promo", "delivery"], extra }: {
  action: string; f: Record<string, string | undefined>; employees: { id: string; employeeNo: string; firstName: string }[];
  places: { cities: string[]; zips: string[]; counties: string[] }; show?: string[]; extra?: React.ReactNode;
}) {
  const sel = (name: string, label: string, opts: [string, string][]) => show.includes(name) && (
    <label className="col g4 xs" key={name}>{label}<select name={name} defaultValue={f[name] ?? ""} className="field"><option value="">All</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  return (
    <form method="get" action={action} className="card row" style={{ flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
      {extra}
      {sel("employee", "Employee", [["none", "Unassigned"], ...employees.map((e) => [e.id, `${e.employeeNo} ${e.firstName}`] as [string, string])])}
      {sel("city", "City", places.cities.map((c) => [c, c]))}
      {sel("zip", "ZIP", places.zips.map((c) => [c, c]))}
      {sel("county", "County", places.counties.map((c) => [c, c]))}
      {show.includes("from") && <label className="col g4 xs">From<input type="date" name="from" defaultValue={f.from ?? ""} className="field" /></label>}
      {show.includes("to") && <label className="col g4 xs">To<input type="date" name="to" defaultValue={f.to ?? ""} className="field" /></label>}
      {sel("outcome", "Call outcome", Object.entries(OUTCOMES))}
      {sel("participation", "Participation", Object.entries(PARTICIPATION))}
      {sel("promo", "Promotion", Object.entries(PROMO_STATUS))}
      {sel("delivery", "Delivery", Object.entries(DELIVERY))}
      <button className="btn sm" type="submit">Filter</button>
      <Link className="link xs" href={action}>Clear</Link>
    </form>
  );
}
