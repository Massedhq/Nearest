/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { adminDemos, demoStats, demoChoices, readDemoFilters, ensureDemoSeed } from "@/lib/demo";
import { bulkDemo, setAllDemos, setDemoActive } from "@/app/admin/demo-actions";
import { SelectAll } from "@/components/demo/SelectAll";
import { money } from "@/lib/time";

export const metadata = { title: "Marketplace Demo Profiles" };
export const dynamic = "force-dynamic";

/** Admin → Marketplace Demo Profiles (2026-12-29): overview, filters, every profile, bulk actions. */
export default async function DemoAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  await ensureDemoSeed();
  const sp = await searchParams;
  const f = readDemoFilters(sp);
  const [rows, stats, choices] = await Promise.all([adminDemos(f), demoStats(), demoChoices()]);
  const msg = typeof sp.msg === "string" ? sp.msg : "";
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const back = `/admin/demo${qs ? `?${qs}` : ""}`;
  const noPhoto = rows.filter((r) => !r.d.photoUrl).length;

  return (
    <>
      <AdminHead eyebrow="Marketplace Demo Profiles" title="Demo profiles" right={<span className="row" style={{ gap: 10 }}><Link className="btn ghost sm" style={{ width: "auto" }} href="/admin/demo/requests">Service requests · {stats.requests}</Link><Link className="btn sm" style={{ width: "auto" }} href="/admin/demo/new">+ Create a profile</Link></span>} />
      {msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{msg}</span></div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 12, marginBottom: 14 }}>
        <Kpi n={stats.total} l="Demo profiles" /><Kpi n={stats.active} l="Active (on the site)" /><Kpi n={stats.inactive} l="Inactive (hidden)" /><Kpi n={stats.requests} l="Service requests" />
      </div>

      <div className="card" style={{ gap: 10, marginBottom: 14 }}>
        <div className="row between" style={{ gap: 10, flexWrap: "wrap" }}>
          <span className="small"><b>All demo profiles at once</b><br /><span className="xs muted">Sample profiles always show after every real professional, labeled &quot;Sample profile&quot;, with Request This Service instead of Book. They never count as registrations, bookings or revenue.</span></span>
          <span className="row" style={{ gap: 8 }}>
            <form action={setAllDemos}><input type="hidden" name="on" value="1" /><button className="btn sm" style={{ width: "auto" }}>Activate all</button></form>
            <form action={setAllDemos}><input type="hidden" name="on" value="0" /><button className="btn ghost sm" style={{ width: "auto" }}>Deactivate all</button></form>
          </span>
        </div>
        {noPhoto > 0 && <span className="xs b">{noPhoto} profile{noPhoto === 1 ? " has" : "s have"} no photo yet — they show initials until you add one.</span>}
      </div>

      <div className="acols" style={{ marginBottom: 14 }}>
        <Breakdown title="By category" rows={stats.byCategory} />
        <Breakdown title="By city" rows={stats.byCity} />
      </div>

      <form className="card" style={{ gap: 10, marginBottom: 14 }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label className="field" style={{ flex: 2, minWidth: 180 }}><span>Name</span><input name="q" defaultValue={f.q ?? ""} placeholder="Name or business" /></label>
          <label className="field" style={{ flex: 1, minWidth: 150 }}><span>City</span><select name="city" defaultValue={f.city ?? ""}><option value="">Any</option>{choices.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field" style={{ flex: 1, minWidth: 150 }}><span>Category</span><select name="cat" defaultValue={f.cat ?? ""}><option value="">Any</option>{choices.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field" style={{ flex: 1, minWidth: 130 }}><span>Status</span><select name="status" defaultValue={f.status ?? ""}><option value="">Any</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          <button className="btn sm" style={{ width: "auto" }}>Filter</button><Link className="link small" href="/admin/demo">Clear</Link>
        </div>
      </form>

      <form action={bulkDemo} className="card" style={{ padding: 0 }}>
        <input type="hidden" name="back" value={back} />
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", padding: "12px 14px", borderBottom: "1px solid #1C1C1F" }}>
          <span className="small b">With selected:</span>
          <button name="op" value="activate" className="btn sm" style={{ width: "auto" }}>Activate</button>
          <button name="op" value="deactivate" className="btn ghost sm" style={{ width: "auto" }}>Deactivate</button>
          <span className="row" style={{ gap: 6, alignItems: "center" }}>
            <label className="xs row" style={{ gap: 4 }}><input type="checkbox" name="sure" value="yes" /> Yes, delete for good</label>
            <button name="op" value="delete" className="btn ghost sm" style={{ width: "auto", color: "#F2A38F" }}>Delete</button>
          </span>
          <span className="sp" style={{ flex: 1 }} /><span className="xs muted">{rows.length} shown</span>
        </div>
        <table className="tbl">
          <thead><tr><th><SelectAll /></th><th>Profile</th><th>Category</th><th>City</th><th>Services</th><th>Photos</th><th>Requests</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="empty">No profiles match.</td></tr>}
            {rows.map((r) => {
              const low = [...(r.d.services ?? [])].sort((a, b) => a.priceCents - b.priceCents)[0];
              return (
                <tr key={r.d.id}>
                  <td><input type="checkbox" name="ids" value={r.d.id} aria-label={`Select ${r.d.displayName}`} /></td>
                  <td>
                    <span className="row" style={{ gap: 8, alignItems: "center" }}>
                      {r.d.photoUrl ? <img src={r.d.photoUrl} alt="" style={{ width: 34, height: 34, borderRadius: 17, objectFit: "cover" }} /> : <span className="avatar" style={{ width: 34, height: 34, fontSize: 12 }}>{r.d.displayName.slice(0, 1)}</span>}
                      <span><b className="small">{r.d.displayName}</b><br /><span className="xs muted">{r.d.businessName}</span></span>
                    </span>
                  </td>
                  <td className="small">{r.category ?? "—"}</td>
                  <td className="small">{r.city ?? "—"}</td>
                  <td className="small">{(r.d.services ?? []).length}{low ? ` · from ${money(low.priceCents)}` : ""}</td>
                  <td className="small">{r.d.photoUrl ? "Photo" : <b>No photo</b>} · {(r.d.portfolio ?? []).length} work</td>
                  <td className="small">{r.requests}</td>
                  <td className="small">{r.d.active ? "Active" : <span className="muted">Inactive</span>}</td>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>
                    <Link className="link xs" href={`/admin/demo/${r.d.id}`}>Edit</Link>{" · "}
                    <Link className="link xs" href={`/demo/${r.d.id}`} target="_blank">Preview</Link>{" · "}
                    <button formAction={setDemoActive} name="id" value={r.d.id} className="link xs">{r.d.active ? "Deactivate" : "Activate"}</button>
                    <input type="hidden" name={`on_${r.d.id}`} value={r.d.active ? "0" : "1"} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </form>
    </>
  );
}

function Kpi({ n, l }: { n: number; l: string }) {
  return <div className="card" style={{ gap: 2 }}><span className="disp" style={{ fontSize: 30 }}>{n}</span><span className="xs muted">{l}</span></div>;
}
function Breakdown({ title, rows }: { title: string; rows: [string, { total: number; active: number }][] }) {
  return (
    <div className="card" style={{ gap: 0 }}>
      <span className="eyebrow" style={{ paddingBottom: 6 }}>{title}</span>
      {rows.length === 0 && <span className="small muted">None yet.</span>}
      {rows.map(([k, v]) => <div key={k} className="row between small" style={{ padding: "6px 0", borderTop: "1px solid #1C1C1F" }}><span>{k}</span><span className="muted">{v.total} · {v.active} active</span></div>)}
    </div>
  );
}
