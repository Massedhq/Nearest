import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveCampaign, setCampaignStatus } from "@/app/admin/co-actions";
import { CAMPAIGN_STATUS } from "@/lib/co/constants";
import { db, coScripts } from "@/db";
import { employeesFor } from "@/lib/co/admin";

export const metadata = { title: "Campaign Management" };
export const dynamic = "force-dynamic";

const NEXT: Record<string, [string, string][]> = {
  draft: [["active", "Activate"], ["archived", "Archive"]], active: [["paused", "Pause"], ["completed", "Complete"]],
  paused: [["active", "Resume"], ["completed", "Complete"]], completed: [["active", "Reopen"], ["archived", "Archive"]], archived: [["draft", "Restore as draft"]],
};

export default async function Campaigns({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string }> }) {
  const { campaign, campaigns } = await coPage();
  const sp = await searchParams;
  const editing = sp.new ? null : campaigns.find((x) => x.id === sp.edit) ?? campaign;
  const scripts = await db.select({ id: coScripts.id, title: coScripts.title, status: coScripts.status }).from(coScripts);
  const emps = editing ? await employeesFor(editing.id) : [];
  const v = editing;
  return (
    <CoShell active="campaigns" title="Campaign Management" campaign={campaign} campaigns={campaigns} back="/admin/co/campaigns">
      <section className="card col g8">
        <span className="b">All campaigns</span>
        <table className="tbl"><thead><tr><th>Campaign</th><th>Dates</th><th>Status</th><th>Change status</th><th /></tr></thead><tbody>
          {campaigns.map((x) => (
            <tr key={x.id}>
              <td><b>{x.name}</b><div className="xs muted">{x.subtitle}</div></td>
              <td className="xs">{x.startsOn ?? "—"} → {x.endsOn ?? "—"}</td>
              <td><span className={`tag ${x.status === "active" ? "ok" : x.status === "paused" ? "warn" : ""}`}>{CAMPAIGN_STATUS[x.status]}</span></td>
              <td><div className="row" style={{ gap: 6 }}>{(NEXT[x.status] ?? []).map(([s, l]) => <form key={s} action={setCampaignStatus}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="status" value={s} /><button className="btn ghost sm">{l}</button></form>)}</div></td>
              <td><a className="link xs" href={`/admin/co/campaigns?edit=${x.id}`}>Edit</a></td>
            </tr>
          ))}
        </tbody></table>
        <p className="xs muted" style={{ margin: 0 }}>Nothing is ever deleted — completed and archived campaigns keep every business, call report and follow-up. <a className="link" href="/admin/co/campaigns?new=1">+ New campaign</a></p>
      </section>
      <section className="card col g8">
        <span className="b">{v ? `Edit ${v.name}` : "New campaign"}</span>
        <ActionForm action={saveCampaign} submitLabel={v ? "Save campaign" : "Create campaign"}>
          {v && <input type="hidden" name="id" value={v.id} />}
          <div className="grid2">
            <label className="col g4 xs">Campaign name<input className="field" name="name" defaultValue={v?.name ?? ""} required /></label>
            <label className="col g4 xs">Banner line (shown to callers)<input className="field" name="subtitle" defaultValue={v?.subtitle ?? ""} placeholder="Independent donut shop outreach" /></label>
            <label className="col g4 xs">Start date<input className="field" type="date" name="startsOn" defaultValue={v?.startsOn ?? ""} /></label>
            <label className="col g4 xs">End date<input className="field" type="date" name="endsOn" defaultValue={v?.endsOn ?? ""} /></label>
          </div>
          <label className="col g4 xs">Description<textarea className="field" name="description" rows={2} defaultValue={v?.description ?? ""} /></label>
          <label className="col g4 xs">Objectives<textarea className="field" name="objectives" rows={2} defaultValue={v?.objectives ?? ""} /></label>
          <label className="col g4 xs">Caller instructions<textarea className="field" name="instructions" rows={6} defaultValue={v?.instructions ?? ""} /></label>
          <label className="col g4 xs">Participation requirements<textarea className="field" name="requirements" rows={3} defaultValue={v?.requirements ?? ""} /></label>
          <label className="col g4 xs">Talking points — one per line (shown in every caller&apos;s workspace; never put card placement details here)<textarea className="field" name="talkingPoints" rows={10} defaultValue={(v?.talkingPoints ?? []).join("\n")} /></label>
          <label className="col g4 xs">Approved phone script<select className="field" name="scriptId" defaultValue={v?.scriptId ?? ""}><option value="">— none —</option>{scripts.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.status})</option>)}</select></label>
        </ActionForm>
        {v && <p className="xs muted" style={{ margin: 0 }}>Assigned employees: {emps.length ? emps.map((e) => `${e.employeeNo} ${e.firstName} ${e.lastName}`).join(", ") : "none yet"} — add them in Employees. Business directory: import it in Import / Export.</p>}
      </section>
    </CoShell>
  );
}
