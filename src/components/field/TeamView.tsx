import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, teamAssistants, users } from "@/db";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import type { FieldActor } from "@/lib/team";
import { MAX_TEAM_ASSISTANTS } from "@/lib/team";
import { inviteTeamAssistant, resendTeamAssistant, removeTeamAssistant, createAssistantLogin, resetAssistantPassword, saveAssistantSigner, setWorkCheck, cancelWorkCheck, restoreTeamAssistant } from "@/app/field-actions";
import { ensureMondayCheck, totalWorked, workText, lockViews, NOTICE_TITLE } from "@/lib/work-check";
import { viewAsAssistant } from "@/app/task-actions";
import { minutesToday } from "@/lib/field-tasks";
import { TimeBar } from "./TaskViews";
import { orientationProgress, SECTIONS } from "@/lib/orientation";

/** Owners: invite and remove their own assistants, and see what each one did lately. The main owner sees every owner's. */
export async function TeamView({ actor }: { actor: FieldActor }) {
  await ensureMondayCheck().catch(() => undefined);
  const rows = await db.select({ a: teamAssistants, owner: users.firstName }).from(teamAssistants).innerJoin(users, eq(users.id, teamAssistants.ownerId))
    .where(and(inArray(teamAssistants.status, ["invited", "active", "ended"]), actor.scope ? eq(teamAssistants.ownerId, actor.user.id) : sql`true`))
    .orderBy(desc(teamAssistants.createdAt));
  const ids = rows.map((r) => r.a.userId).filter((x): x is string => !!x);
  const recent = ids.length ? (await db.execute(sql`select l.action, l.created_at as at, l.after, u.first_name as who from activity_log l join users u on u.id = l.actor_user_id
    where l.actor_user_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) order by l.created_at desc limit 40`)).rows as { action: string; at: string; after: Record<string, unknown> | null; who: string | null }[] : [];
  const mins = await minutesToday(ids);
  const totals = new Map(await Promise.all(ids.map(async (id) => [id, await totalWorked(id)] as const)));
  const at = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const start = await orientationProgress(ids);
  const views = await lockViews(rows.filter((r) => r.a.status === "ended").map((r) => r.a.id));
  const minHours = (await (await import("@/lib/field-goals")).fieldGoals()).minHours;
  const label = (a: string) => a.replace(/^field\./, "").replace(/^vouchers\./, "cards ").replace(/^live\./, "").replace(/_/g, " ");
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="card" style={{ gap: 12 }}>
        <span className="eyebrow">Add an assistant — set her password</span>
        <span className="xs muted">They get their own login and work only your outreach and your area: tasks and reports, organizations, calls and emails, meetings and drop-offs, card requests (you approve), pop-ups, professional sign-ups, video educators, ad prep (you approve), training and the live vote map. They never see money, students, card numbers or codes, settings, or anyone else&apos;s area. Up to {MAX_TEAM_ASSISTANTS}.</span>
        <ActionForm action={createAssistantLogin} submitLabel="Create her login">
          <div className="grid2">
            <div className="field"><label>Name she goes by</label><input name="name" required maxLength={80} placeholder="Nicky" /></div>
            <div className="field"><label>Her email (she signs in with it)</label><input name="email" type="email" required maxLength={160} placeholder="info@usenearest.com" /></div>
            <div className="field"><label>Password (10+ characters — or leave empty and one is made)</label><input name="password" type="text" autoComplete="new-password" minLength={10} maxLength={128} /></div>
            <div className="field"><label>Legal name (for signing agreements)</label><input name="legalName" maxLength={120} placeholder="Nicole Corbin" /></div>
            <div className="field"><label>Department / title</label><input name="title" maxLength={120} placeholder="Outreach &amp; Marketing Department" /></div>
          </div>
          <label className="row small" style={{ gap: 8 }}><input type="checkbox" name="canSign" /> Allowed to sign video educator agreements for Nearest</label>
          <label className="row small" style={{ gap: 8 }}><input type="checkbox" name="sendEmail" defaultChecked /> Email her the sign-in link, email and password</label>
        </ActionForm>
        <details><summary className="link xs">Or email her an invitation link instead</summary>
          <div style={{ marginTop: 10 }}>
            <ActionForm action={inviteTeamAssistant} submitLabel="Send invitation" buttonClass="btn ghost sm">
              <div className="grid2">
                <div className="field"><label>Name</label><input name="name" required maxLength={80} /></div>
                <div className="field"><label>Their email (they sign in with it)</label><input name="email" type="email" required maxLength={160} placeholder="name@usenearest.com" /></div>
              </div>
            </ActionForm>
          </div>
        </details>
      </section>
      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Assistants</span>
        {rows.length === 0 ? <span className="small muted">No assistants yet.</span> : rows.map(({ a, owner }) => (
          <div key={a.id} className="col fsep" style={{ gap: 8, paddingBottom: 12 }}>
            <div className="row between" style={{ flexWrap: "wrap" }}>
              <span className="b">{a.name} <span className="xs muted">· {a.email}{actor.scope === null ? ` · works for ${owner}` : ""}{a.legalName ? ` · ${a.legalName}` : ""}{a.title ? `, ${a.title}` : ""}</span></span>
              <span className={`tag ${a.status === "active" ? "ok" : a.status === "ended" ? "bad" : "warn"}`}>{a.status === "active" ? "Active" : a.status === "ended" ? "Access ended" : a.inviteExpiresAt.getTime() < Date.now() ? "Invitation expired" : "Invited"}</span>
            </div>
            {a.status === "ended" && (
              <div className="card small" style={{ gap: 6, borderColor: "#6A2F26" }}>
                <b>Locked out {a.endedAt ? at(a.endedAt) : ""} — {workText(a.endedMinutes ?? 0)} logged at the work check</b>
                {(() => {
                  const v = views.get(a.id) ?? [];
                  return v.length === 0
                    ? <span className="tag" style={{ alignSelf: "flex-start" }}>Hasn&apos;t signed in since — she hasn&apos;t seen the notice yet</span>
                    : <div className="col" style={{ gap: 4 }}>
                        <span className="tag bad" style={{ alignSelf: "flex-start" }}>Signed in and saw the notice {v.length} time{v.length === 1 ? "" : "s"} · last {at(v[0].at)}</span>
                        <details><summary className="link xs">See every try</summary>
                          <div className="col" style={{ gap: 2, marginTop: 6 }}>{v.slice(0, 50).map((x, i) => <span key={i} className="xs">{at(x.at)} · {x.device ?? "Unknown device"}</span>)}</div>
                        </details>
                      </div>;
                })()}
                <span className="muted">When she signs in she sees only a black screen with this notice:</span>
                <details><summary className="link xs">Read the notice</summary>
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}><b>{NOTICE_TITLE}</b>{(a.endNotice ?? "").split(/\n\n+/).map((p, i) => <span key={i}>{p}</span>)}<b>Nearest Management</b></div>
                </details>
                <form action={restoreTeamAssistant}><input type="hidden" name="id" value={a.id} /><ConfirmSubmit label="Restore her access" ask={`Give ${a.name} her access back? The notice and the logged time stay in the record.`} /></form>
              </div>
            )}
            {a.status === "active" && (
              <div className="card small" style={{ gap: 6 }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}><b>Work check</b><span className="muted">Total logged work so far: <b>{workText(a.userId ? totals.get(a.userId) ?? 0 : 0)}</b></span></div>
                {a.checkStatus === "scheduled" && a.checkAt ? (
                  <>
                    <span>On <b>{at(a.checkAt)}</b>: if she has logged less than <b>{workText(a.checkMinMinutes ?? 120)}</b>, her logged time is saved and she&apos;s locked out — she&apos;ll only see the {NOTICE_TITLE.toLowerCase()}. You get a bell and an email either way.</span>
                    <form action={cancelWorkCheck}><input type="hidden" name="id" value={a.id} /><ConfirmSubmit label="Cancel this check" ask={`Cancel ${a.name}'s work check?`} /></form>
                  </>
                ) : a.checkStatus === "passed" ? <span className="muted">Passed the last check with {workText(a.endedMinutes ?? 0)} logged.</span> : null}
                <details><summary className="link xs">{a.checkStatus === "scheduled" ? "Change the check" : "Set a work check"}</summary>
                  <ActionForm action={setWorkCheck} submitLabel="Save work check" buttonClass="btn ghost sm">
                    <input type="hidden" name="id" value={a.id} />
                    <div className="grid2">
                      <div className="field"><label>Day</label><input name="date" type="date" required /></div>
                      <div className="field"><label>Time (Central)</label><input name="time" type="time" defaultValue="00:00" /></div>
                      <div className="field"><label>Minimum logged work (hours)</label><input name="hours" type="number" min="0.25" step="0.25" defaultValue={((a.checkMinMinutes ?? 120) / 60).toString()} /></div>
                    </div>
                  </ActionForm>
                </details>
              </div>
            )}
            {a.status === "active" && <TimeBar time={a.userId ? mins.get(a.userId) : undefined} goal={minHours} />}
            {a.status === "active" && a.userId && (() => {
              const p = start.get(a.userId);
              return <span className={`tag ${p?.finishedAt ? "ok" : "warn"}`} style={{ alignSelf: "flex-start" }}>{p?.finishedAt ? `Start here done ${p.finishedAt.toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" })}` : `Start here: ${p?.done ?? 0} of ${SECTIONS.length} sections — workspace locked until done`}</span>;
            })()}
            <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
              {a.status === "active" && <form action={viewAsAssistant}><input type="hidden" name="id" value={a.id} /><button className="link xs b">See {a.name.split(" ")[0]}&apos;s screen</button></form>}
              {a.status === "invited" && <form action={resendTeamAssistant}><input type="hidden" name="id" value={a.id} /><button className="link xs">Send a new link</button></form>}
              <form action={removeTeamAssistant}><input type="hidden" name="id" value={a.id} /><ConfirmSubmit label="Remove" ask={`Remove ${a.name}? Their access ends right away. Everything they logged stays.`} /></form>
            </div>
            {a.status === "active" && (
              <details><summary className="link xs">Password and signing</summary>
                <div className="grid2" style={{ marginTop: 10, alignItems: "start" }}>
                  <ActionForm action={resetAssistantPassword} submitLabel="Set new password" buttonClass="btn ghost sm">
                    <input type="hidden" name="id" value={a.id} />
                    <div className="field"><label>New password (empty = make one)</label><input name="password" type="text" autoComplete="new-password" maxLength={128} /></div>
                    <label className="row small" style={{ gap: 8 }}><input type="checkbox" name="sendEmail" defaultChecked /> Email it to her with the sign-in link</label>
                  </ActionForm>
                  <ActionForm action={saveAssistantSigner} submitLabel="Save signing" buttonClass="btn ghost sm">
                    <input type="hidden" name="id" value={a.id} />
                    <div className="field"><label>Legal name</label><input name="legalName" maxLength={120} defaultValue={a.legalName ?? ""} /></div>
                    <div className="field"><label>Department / title</label><input name="title" maxLength={120} defaultValue={a.title ?? ""} /></div>
                    <label className="row small" style={{ gap: 8 }}><input type="checkbox" name="canSign" defaultChecked={a.canSign} /> Can sign video educator agreements for Nearest</label>
                  </ActionForm>
                </div>
              </details>
            )}
          </div>
        ))}
      </section>
      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">What your assistants did lately</span>
        {recent.length === 0 ? <span className="small muted">Nothing yet.</span> : (
          <table className="tbl"><tbody>{recent.map((r, i) => (
            <tr key={i}><td className="small">{new Date(r.at).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
              <td className="small b">{r.who}</td><td className="small">{label(r.action)}{r.after && typeof r.after === "object" && ("name" in r.after || "place" in r.after) ? ` — ${String(r.after.name ?? r.after.place)}` : ""}</td></tr>
          ))}</tbody></table>
        )}
      </section>
    </div>
  );
}
