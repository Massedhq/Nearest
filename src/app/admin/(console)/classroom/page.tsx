import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { adminEnrollments, adminCounts, filterChoices, readAdminFilters, shirtOf, listOf, getTerms, cardsShown, type Kind } from "@/lib/classroom";
import { allSeries } from "@/lib/class-series";
import { setClassroomCard } from "@/app/admin/classroom-actions";
import { unpublishClass } from "@/app/admin/series-actions";
import { TZ } from "@/lib/time";

export const metadata = { title: "Nearest Classroom" };
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const STATUS: Record<string, string> = { active: "Enrolled", pending_guardian: "Waiting for guardian", paused: "Paused", removed: "Removed" };

/** Main owner: everyone enrolled in Nearest Classroom — professionals (free training) and models — with filters + CSV. */
export default async function ClassroomAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMainOwner({ page: true });
  const sp = await searchParams;
  const kind: Kind = sp.tab === "model" ? "model" : "pro";
  const f = readAdminFilters(sp);
  const [{ rows, termsVersion }, counts, choices, terms, shown, classes] = await Promise.all([adminEnrollments(kind, f), adminCounts(), filterChoices(), getTerms(), cardsShown(), allSeries()]);
  const msg = typeof sp.msg === "string" ? sp.msg : "";
  const qs = new URLSearchParams(Object.entries({ ...f, tab: kind }).filter(([, v]) => v) as [string, string][]).toString();
  const sel = (name: keyof typeof f, opts: [string, string][], label: string) => (
    <label className="field" style={{ minWidth: 150 }}><span>{label}</span>
      <select name={name} defaultValue={f[name] ?? ""}><option value="">Any</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  return (
    <>
      <AdminHead eyebrow="Model & Professional Sign-Up" title="Sign-up dashboard" right={<Link className="btn ghost sm" style={{ width: "auto" }} href="/admin/classroom/terms">Terms &amp; Conditions · v{terms.version}</Link>} />
      {msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{msg}</span></div>}
      {/* 2026-12-29, owner: one place to hide the sign-up cards and take classes offline. */}
      <div className="acols" style={{ marginBottom: 16 }}>
        <div className="card" style={{ gap: 10 }}>
          <span className="eyebrow">Show on the site</span>
          {(["pro", "model"] as const).map((k) => (
            <div key={k} className="row between" style={{ gap: 10, alignItems: "center", borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
              <span className="small"><b>{k === "pro" ? "Register for FREE Hands-On Training" : "Become a Nearest Model"}</b><br /><span className="xs muted">{k === "pro" ? "I am a professional" : "I am a student · I am not a student"} · {shown[k] ? "Showing" : "Hidden"}</span></span>
              <form action={setClassroomCard}><input type="hidden" name="kind" value={k} /><input type="hidden" name="on" value={shown[k] ? "0" : "1"} />
                <button className={shown[k] ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }}>{shown[k] ? "Hide it" : "Show it"}</button></form>
            </div>
          ))}
          <span className="xs muted">Hiding a card takes it off the site and stops new sign-ups. People already enrolled keep their enrollment.</span>
        </div>
        <div className="card" style={{ gap: 10 }}>
          <div className="row between"><span className="eyebrow">Classes</span><Link className="link small" href="/admin/free-classes/new">+ New free class</Link></div>
          {classes.length === 0 && <span className="small muted">No classes yet.</span>}
          {classes.map((c) => (
            <div key={c.id} className="row between" style={{ gap: 10, alignItems: "center", borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
              <span className="small"><b>{c.title}</b><br /><span className="xs muted">{c.status === "published" ? "Live — showing" : "Offline — not showing"}</span></span>
              <span className="row" style={{ gap: 8, alignItems: "center" }}>
                {c.status === "published" && <form action={unpublishClass}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value="signups" /><button className="btn ghost sm" style={{ width: "auto" }}>Take it offline</button></form>}
                <Link className="link small" href={`/admin/free-classes/${c.id}`}>{c.status === "published" ? "Manage" : "Manage / publish"}</Link>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
        <Kpi n={counts.pro} l="Professionals enrolled" /><Kpi n={counts.model} l="Models enrolled" /><Kpi n={counts.students} l="Verified students (models)" /><Kpi n={counts.pending} l="Waiting for guardian" /><Kpi n={counts.old} l="On older Terms" />
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <Link className={`chip${kind === "pro" ? " on" : ""}`} href="/admin/classroom?tab=pro">Professionals</Link>
        <Link className={`chip${kind === "model" ? " on" : ""}`} href="/admin/classroom?tab=model">Models</Link>
        <span className="sp" style={{ flex: 1 }} />
        <a className="btn ghost sm" style={{ width: "auto" }} href={`/api/admin/classroom/export?${qs}`}>Download CSV</a>
      </div>
      <form className="card" style={{ gap: 10, marginBottom: 14 }}>
        <input type="hidden" name="tab" value={kind} />
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          {sel("city", choices.cities.map((c) => [String(c.id), `${c.name}, ${c.state}`]), "City")}
          <label className="field" style={{ minWidth: 110 }}><span>ZIP</span><input name="zip" defaultValue={f.zip ?? ""} inputMode="numeric" /></label>
          <label className="field" style={{ minWidth: 150 }}><span>Enrolled from</span><input type="date" name="from" defaultValue={f.from ?? ""} /></label>
          <label className="field" style={{ minWidth: 150 }}><span>Enrolled to</span><input type="date" name="to" defaultValue={f.to ?? ""} /></label>
          {sel("status", [["active", "Enrolled"], ["pending_guardian", "Waiting for guardian"], ["paused", "Paused"], ["removed", "Removed"]], "Enrollment")}
          {sel("account", [["active", "Active account"], ["inactive", "Inactive account"]], "Account")}
          {kind === "pro" && sel("category", choices.categories.map((c) => [String(c.id), c.name]), "Main service")}
          {kind === "model" && sel("student", [["verified", "Verified student"], ["unverified", "Student, not verified"], ["nonstudent", "Not a student"]], "Student")}
          {kind === "model" && sel("guardian", [["waiting", "Waiting"], ["signed", "Signed"], ["na", "Not needed"]], "Guardian")}
          {sel("terms", [["current", `Current (v${termsVersion})`], ["old", "Older version"]], "Terms")}
          {sel("history", [["some", "Has workshops"], ["none", "No workshops yet"]], "Workshops")}
        </div>
        <div className="row" style={{ gap: 8 }}><button className="btn sm" style={{ width: "auto" }}>Filter</button><Link className="link small" href={`/admin/classroom?tab=${kind}`}>Clear</Link></div>
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Name</th><th>Account</th><th>City / ZIP</th>{kind === "pro" ? <th>Main service</th> : <th>Student</th>}<th>{kind === "pro" ? "Wants to learn" : "Styles"}</th><th>Shirt</th><th>Status</th><th>Terms</th><th>Workshops</th><th>Enrolled</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={11} className="empty">No one matches yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.e.id}>
                <td><b>{[r.first, r.last].filter(Boolean).join(" ") || "—"}</b><br /><span className="xs muted">{r.email}</span></td>
                <td className="small">{r.type === "professional" ? "Professional" : r.type === "student" ? "Student" : "18+"}{r.accountStatus !== "active" ? <span className="xs muted"> · {String(r.accountStatus)}</span> : null}</td>
                <td className="small">{r.city ? `${r.city}, ${r.cityState}` : "—"}<br /><span className="xs muted">{r.e.zip ?? ""}</span></td>
                {kind === "pro" ? <td className="small">{r.category ?? "—"}</td> : <td className="small">{r.type === "student" ? (r.verified === "verified" ? "Verified" : "Not verified") : "Not a student"}</td>}
                <td className="small" style={{ maxWidth: 200, whiteSpace: "normal" }}>{listOf((r.e.prefs as Record<string, unknown>)?.styles) || "—"}</td>
                <td className="small">{shirtOf(r.e) || "—"}</td>
                <td className="small">{STATUS[r.e.status] ?? r.e.status}</td>
                <td className="small">{r.e.termsVersion === termsVersion ? "Current" : <span style={{ color: "#E3C58A" }}>v{r.e.termsVersion}</span>}</td>
                <td className="small">{r.workshops}</td>
                <td className="small">{day(r.e.createdAt)}</td>
                <td><Link className="link small" href={`/admin/classroom/${r.e.id}`}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length >= 1000 && <p className="xs muted">Showing the newest 1,000 — narrow the filters or download the CSV.</p>}
    </>
  );
}

function Kpi({ n, l }: { n: number; l: string }) {
  return <div className="card" style={{ gap: 2 }}><span className="disp" style={{ fontSize: 30 }}>{n}</span><span className="xs muted">{l}</span></div>;
}
