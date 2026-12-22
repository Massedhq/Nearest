import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { requireAdmin } from "@/lib/admin";
import { ensureTargets, listTargets, readTargetFilters, targetCounts, TARGET_STATUSES } from "@/lib/targets";
import { TARGET_GROUPS, TARGET_GROUP_LABEL, DECISION_MAKERS, CITY_DEPARTMENTS, STILL_RESEARCHING } from "@/lib/targets-data";
import { addTarget, editTarget, removeTarget, saveTargetProgress } from "@/app/admin/target-actions";

export const metadata = { title: "Target List" };
export const dynamic = "force-dynamic";

const telHref = (p: string) => `tel:${p.replace(/ext.*$/i, "").replace(/[^0-9+]/g, "")}`;

/**
 * Target List (2026-12-22, owner): school districts, colleges, cities, counties, state and federal agencies, workforce
 * boards and community organizations to pitch Nearest to — procurement office + person in charge. Built-in research
 * loads once; owners track status, follow-up day and notes, fix details, add more, and download it as a spreadsheet.
 */
export default async function TargetListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  await ensureTargets();
  const f = readTargetFilters(await searchParams);
  const [rows, counts] = await Promise.all([listTargets(f), targetCounts()]);
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { g: f.g, status: f.status, q: f.q, ...over };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const chip = (on: boolean) => ({ className: on ? "chip on" : "chip", style: { textDecoration: "none" } });

  return (
    <>
      <AdminHead eyebrow="Outreach" title="Target List" right={<a className="btn sm ghost" href={`/api/admin/targets/export${qs({})}`}>Download spreadsheet</a>} />
      <p className="small muted p">Government, school and community organizations to bring Nearest to — each with its procurement office and the person in charge. Every contact came from the organization&apos;s own website, a public board agenda or the Texas Comptroller&apos;s agency list (tap <b>Where we found it</b>). A blank means no published contact was found. Update the status and notes as you go.</p>

      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <Link href={`/admin/targets${qs({ g: undefined })}`} {...chip(!f.g)}>All ({counts.total})</Link>
        {TARGET_GROUPS.map((g) => <Link key={g} href={`/admin/targets${qs({ g })}`} {...chip(f.g === g)}>{TARGET_GROUP_LABEL[g]} ({counts.byGroup[g] ?? 0})</Link>)}
      </div>

      <form className="card" method="get" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10, alignItems: "end" }}>
        {f.g && <input type="hidden" name="g" value={f.g} />}
        <div className="field"><label htmlFor="tl-q">Search</label><input id="tl-q" name="q" defaultValue={f.q ?? ""} placeholder="Name, person, city…" /></div>
        <div className="field"><label htmlFor="tl-s">Status</label>
          <select id="tl-s" name="status" defaultValue={f.status ?? ""}>
            <option value="">Any</option>
            {Object.entries(TARGET_STATUSES).map(([k, v]) => <option key={k} value={k}>{v} ({counts.byStatus[k] ?? 0})</option>)}
            <option value="removed">Removed</option>
          </select>
        </div>
        <button className="btn sm" type="submit">Show</button>
      </form>

      <details className="card">
        <summary><b>Who to ask for</b></summary>
        <p className="small" style={{ marginTop: 8 }}>{DECISION_MAKERS.join(" · ")}</p>
        <p className="xs muted" style={{ margin: "6px 0 0" }}><b>At a city, ask for:</b> {CITY_DEPARTMENTS.join(" · ")}</p>
        <p className="xs muted" style={{ margin: "6px 0 0" }}><b>Still being researched (added in the next round):</b> {STILL_RESEARCHING.join(" · ")}</p>
      </details>

      <details className="card">
        <summary><b>+ Add an organization</b></summary>
        <ActionForm action={addTarget} submitLabel="Add to the Target List" className="col g12" buttonClass="btn sm">
          <div className="grid2">
            <div className="field"><label htmlFor="ta-g">Group</label><select id="ta-g" name="grp" required defaultValue=""><option value="" disabled>Pick one</option>{TARGET_GROUPS.map((g) => <option key={g} value={g}>{TARGET_GROUP_LABEL[g]}</option>)}</select></div>
            <div className="field"><label htmlFor="ta-o">Organization</label><input id="ta-o" name="org" required maxLength={160} /></div>
          </div>
          <TargetFields />
        </ActionForm>
      </details>

      {rows.length === 0 && <div className="card small muted">Nothing matches. Try another group or clear the search.</div>}
      {rows.map((t) => (
        <div key={t.id} className="card col" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="chip">{TARGET_GROUP_LABEL[t.grp] ?? t.grp}</span>
            <span className={t.status === "new" ? "chip" : "chip on"}>{t.status === "removed" ? "Removed" : TARGET_STATUSES[t.status] ?? t.status}</span>
            {t.nextOn && <span className="chip">Follow up {t.nextOn}</span>}
          </div>
          <p style={{ margin: 0 }}><b>{t.org}</b>{t.dept ? <span className="muted"> · {t.dept}</span> : null}</p>
          {(t.person || t.title) && <p className="small" style={{ margin: 0 }}>{t.person ? <b>{t.person}</b> : null}{t.person && t.title ? " — " : ""}{t.title}</p>}
          <div className="row small" style={{ gap: 14, flexWrap: "wrap" }}>
            {t.phone && <a className="link" href={telHref(t.phone)}>{t.phone}</a>}
            {t.email && <><a className="link" href={`mailto:${t.email}`}>{t.email}</a><CopyText text={t.email} label="Copy email" /></>}
          </div>
          {t.address && <p className="xs muted" style={{ margin: 0 }}>{t.address}</p>}
          {t.notes && <p className="xs" style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Notes:</b> {t.notes}</p>}
          {t.source && /^https?:\/\//.test(t.source) && <a className="xs link" href={t.source} target="_blank" rel="noreferrer">Where we found it</a>}
          <details>
            <summary className="small link">Update status &amp; notes</summary>
            <ActionForm action={saveTargetProgress} className="col g12" buttonClass="btn sm">
              <input type="hidden" name="id" value={t.id} />
              <div className="grid2">
                <div className="field"><label htmlFor={`ts-${t.id}`}>Status</label><select id={`ts-${t.id}`} name="status" defaultValue={t.status === "removed" ? "new" : t.status}>{Object.entries(TARGET_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                <div className="field"><label htmlFor={`tn-${t.id}`}>Follow-up day</label><input id={`tn-${t.id}`} type="date" name="nextOn" defaultValue={t.nextOn ?? ""} /></div>
              </div>
              <div className="field"><label htmlFor={`tx-${t.id}`}>Notes</label><textarea id={`tx-${t.id}`} name="notes" rows={3} maxLength={2000} defaultValue={t.notes ?? ""} placeholder="Who you spoke to, what they asked for, next step" /></div>
            </ActionForm>
          </details>
          <details>
            <summary className="small link">Fix contact details</summary>
            <ActionForm action={editTarget} submitLabel="Save details" className="col g12" buttonClass="btn sm">
              <input type="hidden" name="id" value={t.id} />
              <div className="field"><label htmlFor={`to-${t.id}`}>Organization</label><input id={`to-${t.id}`} name="org" required maxLength={160} defaultValue={t.org} /></div>
              <TargetFields t={t} />
            </ActionForm>
            <form action={removeTarget} style={{ marginTop: 8 }}>
              <input type="hidden" name="id" value={t.id} />
              {t.status === "removed" ? <><input type="hidden" name="restore" value="1" /><button className="btn sm ghost" type="submit">Put back on the list</button></>
                : <button className="btn sm ghost" type="submit">Remove from the list</button>}
            </form>
          </details>
        </div>
      ))}
    </>
  );
}

function TargetFields({ t }: { t?: { id: string; dept: string | null; person: string | null; title: string | null; phone: string | null; email: string | null; address: string | null; source: string | null } }) {
  const id = (k: string) => `${k}-${t?.id ?? "new"}`;
  return (
    <>
      <div className="grid2">
        <div className="field"><label htmlFor={id("td")}>Department</label><input id={id("td")} name="dept" maxLength={160} defaultValue={t?.dept ?? ""} placeholder="Purchasing, Youth Services…" /></div>
        <div className="field"><label htmlFor={id("tp")}>Person in charge</label><input id={id("tp")} name="person" maxLength={120} defaultValue={t?.person ?? ""} /></div>
      </div>
      <div className="field"><label htmlFor={id("tt")}>Their title (and any other contacts)</label><input id={id("tt")} name="title" maxLength={400} defaultValue={t?.title ?? ""} /></div>
      <div className="grid2">
        <div className="field"><label htmlFor={id("tph")}>Phone</label><input id={id("tph")} name="phone" maxLength={60} defaultValue={t?.phone ?? ""} /></div>
        <div className="field"><label htmlFor={id("te")}>Email</label><input id={id("te")} name="email" type="email" maxLength={160} defaultValue={t?.email ?? ""} /></div>
      </div>
      <div className="field"><label htmlFor={id("ta")}>Address</label><input id={id("ta")} name="address" maxLength={300} defaultValue={t?.address ?? ""} /></div>
      <div className="field"><label htmlFor={id("ts")}>Where you found it (link)</label><input id={id("ts")} name="source" maxLength={500} defaultValue={t?.source ?? ""} /></div>
    </>
  );
}
