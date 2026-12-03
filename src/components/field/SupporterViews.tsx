import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Uploader } from "@/components/Uploader";
import { BusinessTile } from "@/components/BusinessTile";
import type { FieldActor } from "@/lib/team";
import { ownerFirstName } from "@/lib/team";
import { ADD_LABEL, ASK_TEXT, STATUS_LABEL, SUPPORTER_TAB, initials, prefillFrom, supporterFor, supportersFor, type SourceType } from "@/lib/community-supporters";
import { addCommunitySupporter, editSupporter, removeSupporterLogo, saveSupporterLogo, setSupporterStatus } from "@/app/community-supporter-actions";

const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const FROM: Record<string, string> = { org: "Organization", placement: "Community placement", popup: "Pop-up / event", manual: "Added directly" };

/** The "Add this business to Community Supporters" tab inside an organization, a placement or a pop-up. */
export async function SupporterAddLink({ base, type, id, compact = false }: { base: string; type: SourceType; id: string; compact?: boolean }) {
  const have = await supporterFor(type, id);
  if (compact) return have
    ? <Link className="link xs" href={`${base}/supporters#s-${have.id}`}>{SUPPORTER_TAB}: {STATUS_LABEL[have.status]}</Link>
    : <Link className="link xs" href={`${base}/supporters?add=${type}:${id}#add`}>{ADD_LABEL}</Link>;
  return (
    <section className="card" style={{ gap: 8 }}>
      <span className="eyebrow">{SUPPORTER_TAB}</span>
      {have
        ? <p className="p small">{have.name} is on the {SUPPORTER_TAB} list — <b>{STATUS_LABEL[have.status]}</b>. <Link className="link" href={`${base}/supporters#s-${have.id}`}>Open it</Link></p>
        : <>
            <span className="xs muted">Did they say yes to our materials? Ask if we may list them on our website as a business that supports Nearest. A comment is optional.</span>
            <Link className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} href={`${base}/supporters?add=${type}:${id}#add`}>{ADD_LABEL}</Link>
          </>}
    </section>
  );
}

/** Field team → Community supporters (owners + assistants). */
export async function SupportersView({ actor, base, add, added }: { actor: FieldActor; base: string; add?: string; added?: string }) {
  const [type, id] = (add ?? "").split(":");
  const pre = type && id ? await prefillFrom(actor, type, id) : null;
  const already = pre?.sourceId ? await supporterFor(pre.sourceType, pre.sourceId) : null;
  const rows = await supportersFor(actor);
  const owner = !actor.assistant;
  const boss = await ownerFirstName(actor.ownerId);
  const groups: [string, typeof rows][] = [["Waiting for approval", rows.filter((r) => r.status === "pending")], ["On the website", rows.filter((r) => r.status === "published")], ["Taken off", rows.filter((r) => r.status === "removed")]];
  return (
    <div className="col" style={{ gap: 18 }}>
      {added && <div className="card ok small">{added.slice(0, 300)}</div>}
      <section className="card" style={{ gap: 12 }} id="add">
        <span className="eyebrow">{pre ? ADD_LABEL : `Add a business to ${SUPPORTER_TAB}`}</span>
        <span className="xs muted">Businesses that let us put out cards or materials can be listed on our website under &ldquo;Community businesses that support Nearest&rdquo; — only if they say yes. {owner ? "What you add goes on the website right away." : `It goes on the website once ${boss} approves it.`} No logo? Their initials are shown.{!pre && " Easiest: open the organization, community placement or pop-up and tap “" + ADD_LABEL + "” — it fills this in."}</span>
        {already ? <div className="card warn small">{already.name} is already on the list ({STATUS_LABEL[already.status]}). <Link className="link" href={`#s-${already.id}`}>See it</Link></div> : (
          <>
            <div className="card small" style={{ background: "rgba(227,197,138,.12)" }}><b>Ask them:</b> &ldquo;{ASK_TEXT(pre?.name ?? "")}&rdquo;</div>
            <ActionForm action={addCommunitySupporter} submitLabel="Save to Community Supporters">
              <input type="hidden" name="sourceType" value={pre?.sourceType ?? "manual"} />
              {pre?.sourceId && <input type="hidden" name="sourceId" value={pre.sourceId} />}
              <F label="What did they say?"><select name="answer" required defaultValue=""><option value="" disabled>Choose</option><option value="yes">Yes, list us</option><option value="no">No thanks</option></select></F>
              <div className="grid2">
                <F label="Name to show"><input name="name" required maxLength={120} defaultValue={pre?.name} /></F>
                <F label="Kind of business"><input name="kind" maxLength={60} defaultValue={pre?.kind} placeholder="Coffee shop, church, laundromat…" /></F>
                <F label="Street address (for the map)"><input name="street" maxLength={160} defaultValue={pre?.street} /></F>
                <F label="ZIP"><input name="zip" maxLength={10} defaultValue={pre?.zip} /></F>
                <F label="City"><input name="city" maxLength={80} defaultValue={pre?.cityName} /></F>
                <F label="State"><input name="state" maxLength={2} defaultValue={pre?.state ?? "TX"} /></F>
              </div>
              <F label="Their comment (optional)"><textarea name="comment" maxLength={400} placeholder="Only if they want to say something. Leave it empty otherwise." /></F>
              <div className="grid2">
                <F label="Who said yes"><input name="saidYesName" required maxLength={100} defaultValue={pre?.saidYesName} /></F>
                <F label="Their title (optional)"><input name="saidYesTitle" maxLength={80} defaultValue={pre?.saidYesTitle} placeholder="Manager, pastor, owner…" /></F>
              </div>
              <label className="check small"><input type="checkbox" name="consent" required /> They said yes to being listed. They can ask us to take it down at any time.</label>
            </ActionForm>
          </>
        )}
        {pre && <Link className="link xs" href={`${base}/supporters`}>Add a different business instead</Link>}
      </section>

      {groups.map(([title, list]) => (list.length > 0 || title === "On the website") && (
        <section key={title} className="card" style={{ gap: 12 }}>
          <span className="eyebrow">{title} ({list.length})</span>
          {list.length === 0 && <span className="small muted">Nobody yet.</span>}
          {list.map((r) => {
            const canEdit = owner || (r.status === "pending" && r.added_by === actor.user.id);
            const canLogo = owner || r.added_by === actor.user.id;
            return (
              <div key={r.id} id={`s-${r.id}`} className="col fsep" style={{ gap: 8, paddingBottom: 12, scrollMarginTop: 24 }}>
                <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
                  <BusinessTile logo={r.logo_url} initials={initials(r.name)} size={48} />
                  <div className="col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="b">{r.name}</span>
                    <span className="xs muted">{[r.kind, r.city_name && `${r.city_name}${r.state ? `, ${r.state}` : ""}`].filter(Boolean).join(" · ")}</span>
                    {r.comment ? <span className="small" style={{ fontStyle: "italic", overflowWrap: "anywhere" }}>&ldquo;{r.comment}&rdquo;</span> : <span className="xs muted">No comment</span>}
                    <span className="xs muted">{r.said_yes_name}{r.said_yes_title ? ` (${r.said_yes_title})` : ""} said yes · {FROM[r.source_type] ?? r.source_type} · added by {r.added_by_name ?? "—"}{actor.scope === null && r.owner ? ` · ${r.owner}'s area` : ""}</span>
                    {r.status === "removed" && r.removed_reason && <span className="xs muted">Taken off: {r.removed_reason}</span>}
                  </div>
                  <span className={`tag ${r.status === "published" ? "ok" : r.status === "removed" ? "bad" : "warn"}`} style={{ marginLeft: "auto" }}>{STATUS_LABEL[r.status]}</span>
                </div>
                {canLogo && r.status !== "removed" && (
                  <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <Uploader userId={actor.user.id} root="field" folder="supporter" save={saveSupporterLogo.bind(null, r.id)} multiple={false} label={r.logo_url ? "Change logo" : "Add their logo (optional)"} />
                    {r.logo_url && <form action={removeSupporterLogo}><input type="hidden" name="id" value={r.id} /><button className="link xs">Use initials instead</button></form>}
                  </div>
                )}
                {canEdit && r.status !== "removed" && (
                  <details><summary className="link xs">Edit what shows</summary>
                    <ActionForm action={editSupporter} submitLabel="Save">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="grid2">
                        <F label="Name to show"><input name="name" required maxLength={120} defaultValue={r.name} /></F>
                        <F label="Kind of business"><input name="kind" maxLength={60} defaultValue={r.kind ?? ""} /></F>
                        <F label="Street address (for the map)"><input name="street" maxLength={160} defaultValue={r.street ?? ""} /></F>
                        <F label="ZIP"><input name="zip" maxLength={10} defaultValue={r.zip ?? ""} /></F>
                        <F label="City"><input name="city" maxLength={80} defaultValue={r.city_name ?? ""} /></F>
                        <F label="State"><input name="state" maxLength={2} defaultValue={r.state ?? ""} /></F>
                      </div>
                      <F label="Their comment (optional)"><textarea name="comment" maxLength={400} defaultValue={r.comment ?? ""} /></F>
                    </ActionForm>
                  </details>
                )}
                {owner && (
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    {r.status !== "published" && <form action={setSupporterStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="published" /><button className="btn sm" style={{ width: "auto" }}>{r.status === "pending" ? "Approve — put it on the website" : "Put it back on the website"}</button></form>}
                    {r.status !== "removed" && <form action={setSupporterStatus} className="row" style={{ gap: 6, flexWrap: "wrap" }}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="removed" /><input name="reason" className="fin" maxLength={200} placeholder="Why (optional)" style={{ height: 34 }} /><button className="btn ghost sm" style={{ width: "auto" }}>{r.status === "pending" ? "Don't list" : "Take it off the website"}</button></form>}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {owner && <span className="xs muted">On the website: the homepage (&ldquo;Community businesses that support Nearest&rdquo;) and <Link className="link" href="/supporters?tab=businesses" target="_blank">Meet our supporters → Community businesses</Link>. Who said yes is never shown.</span>}
    </div>
  );
}
