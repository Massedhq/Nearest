import Link from "next/link";
import { areaText } from "@/lib/co/areas";
import { currentEmployee } from "@/lib/co/auth";
import { myList, myBusiness, myStats, myHistory, publishedScript } from "@/lib/co/work";
import { OUTCOMES, OUTCOME_TONE, PARTICIPATION, SCRIPT_SECTIONS, VERIFY, PLACEMENT, PROMO_ANSWER, POSITIONS, fullAddress, NA } from "@/lib/co/constants";
import { CopyText } from "@/components/CopyText";
import { LoginForm } from "./LoginForm";
import { CoHeader } from "./Header";
import { CallReportForm } from "./CallReportForm";
import { ScriptTabs } from "@/components/co/ScriptTabs";
import { RELEASE_STOP_SCRIPT, RELEASE_STOP_TITLE } from "@/lib/co/alt-script";

export const dynamic = "force-dynamic";

const val = (v: string | null | undefined, missing = NA) => (v && v.trim() ? v : <span className="na">{missing}</span>);

export default async function Workspace({ searchParams }: { searchParams: Promise<{ b?: string; done?: string; saved?: string }> }) {
  const v = await currentEmployee();
  if (!v) return <LoginForm />;
  const sp = await searchParams;
  const e = v.employee; const c = v.campaign;
  const name = `${e.firstName} ${e.lastName}`;
  const [list, stats] = await Promise.all([myList(e.id), myStats(e.id)]);
  const firstOpen = list.find((x) => !x.done) ?? null;
  const current = sp.b ? await myBusiness(e.id, sp.b) : firstOpen ? await myBusiness(e.id, firstOpen.id) : null;
  const idx = current ? list.findIndex((x) => x.id === current.id) : -1;
  const prev = idx > 0 ? list[idx - 1] : null; const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
  const script = c ? await publishedScript(c.id) : null;
  const history = current ? await myHistory(e.id, current.id) : [];
  const now = new Date();
  const nowDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);
  const nowTime = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  const blocked = !c ? "You aren't assigned to a campaign yet." : c.status !== "active" ? `The ${c.name} campaign is ${c.status} right now, so reports can't be saved.` : c.assignmentsPaused ? "Calling is paused for this campaign right now. Check back soon." : undefined;
  const cities = e.cities.length ? areaText(e.cities) : [...new Set(list.map((x) => x.city).filter(Boolean))].slice(0, 8).join(", ");

  return (
    <>
      <CoHeader name={name} no={e.employeeNo} owner={!!e.adminUserId} />
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="banner">
          <div className="k">ACTIVE CAMPAIGN</div>
          <h2>{c?.name ?? "No campaign"}</h2>
          <div>{c?.subtitle ?? ""}</div>
          {cities && <div className="xs" style={{ color: "#B9D3C2", marginTop: 6 }}>Your cities: {cities}</div>}
        </div>
        <div className="stats">
          {[["Assigned businesses", stats.assigned], ["Completed", stats.completed], ["Remaining", stats.remaining], ["Confirmed participants", stats.confirmed], ["Pending follow-ups", stats.followUps]].map(([l, n]) => (
            <div key={l as string} className="stat"><div className="n">{n}</div><div className="xs muted">{l}</div></div>
          ))}
        </div>
        {stats.overdue > 0 && <div className="card" style={{ borderColor: "#E9B8B2" }}><p style={{ margin: 0 }}><b className="err">{stats.overdue} overdue follow-up{stats.overdue === 1 ? "" : "s"}.</b> <Link href="/campaign-outreach/follow-ups">Open your follow-ups →</Link></p></div>}
        {sp.saved && <p className="ok" role="status" style={{ margin: 0 }}>Call report {sp.saved} saved.</p>}

        {!list.length ? (
          <div className="card"><p className="b" style={{ margin: 0 }}>No businesses are assigned to you yet.</p><p className="muted" style={{ margin: 0 }}>Nearest administration will release your calling list.</p></div>
        ) : !current || (sp.done && !firstOpen) ? (
          <div className="card">
            <p className="b" style={{ margin: 0 }}>Your assigned calling list is complete. Additional assignments will be available once approved by Nearest administration.</p>
            <p style={{ margin: 0 }}><Link href="/campaign-outreach/follow-ups">Your pending follow-ups ({stats.followUps}) →</Link> · <Link href="/campaign-outreach/list">See your list</Link></p>
          </div>
        ) : (
          <>
            <div className="card" style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <span className="b" style={{ fontSize: 18 }}>Business {idx + 1} of {list.length}</span>
              <span className={`pill ${OUTCOME_TONE[current.lastOutcome] ?? ""}`}>{OUTCOMES[current.lastOutcome]}</span>
              {current.participation !== "none" && <span className="pill">{PARTICIPATION[current.participation]}</span>}
              <span style={{ flex: 1 }} />
              {prev ? <Link className="btn ghost" href={`/campaign-outreach?b=${prev.id}`}>← Previous Business</Link> : <span />}
              {next ? <Link className="btn ghost" href={`/campaign-outreach?b=${next.id}`}>Skip to Next Business →</Link> : null}
            </div>
            <div className="grid2">
              <div className="sticky" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <section className="card" aria-labelledby="h-biz">
                  <h3 id="h-biz">Preloaded business information</h3>
                  <div className="b" style={{ fontSize: 20 }}>{current.name}</div>
                  <div className="row">
                    <span className="b" style={{ fontSize: 22, color: "#10271D" }}>{current.phone ?? <span className="na">No phone number</span>}</span>
                    {current.phone && <CopyText text={current.phone} label="Copy Phone Number" />}
                  </div>
                  <div className="row"><span>{fullAddress(current) || <span className="na">Address not available</span>}</span>{fullAddress(current) && <CopyText text={fullAddress(current)} label="Copy Address" />}</div>
                </section>
                <section className="card" aria-labelledby="h-script">
                  <h3 id="h-script">Phone scripts</h3>
                  <ScriptTabs tabs={[
                    { label: `Approved campaign phone script${script ? ` · v${script.version}` : ""}`, body: !script ? <p className="muted" style={{ margin: 0 }}>No published script yet.</p> : SCRIPT_SECTIONS.filter((s) => script.sections[s.key]).map((s, i) => (
                      <details key={s.key} className="sec" open={i < 2}><summary>{s.label}</summary><div className="script">{script.sections[s.key].replaceAll("[Your Name]", e.firstName).replaceAll("[Caller’s Name]", e.firstName).replaceAll("[Employee Name]", e.firstName)}</div></details>
                    )) },
                    { label: RELEASE_STOP_TITLE, body: <><div className="script">{RELEASE_STOP_SCRIPT.replaceAll("[Name]", e.firstName)}</div><div><CopyText text={RELEASE_STOP_SCRIPT.replaceAll("[Name]", e.firstName)} label="Copy script" /></div></> },
                  ]} />
                </section>
                <section className="card" aria-labelledby="h-details">
                  <h3 id="h-details">Business details</h3>
                  <dl className="kv">
                    <dt>Business ID</dt><dd>{current.businessId}</dd><dt>Campaign</dt><dd>{c?.name}</dd>
                    <dt>Street address</dt><dd>{val(current.street)}</dd><dt>Suite or unit</dt><dd>{val(current.suite, "None listed")}</dd>
                    <dt>City</dt><dd>{val(current.city)}</dd><dt>State</dt><dd>{val(current.state)}</dd><dt>ZIP code</dt><dd>{val(current.zip)}</dd>
                    <dt>County</dt><dd>{val(current.county)}</dd><dt>Owner</dt><dd>{val(current.ownerName, "Not Yet Verified")}</dd>
                    <dt>Contact person</dt><dd>{val(current.contactPerson, "Not Yet Verified")}</dd><dt>Website</dt><dd>{current.website ? <a href={/^https?:/.test(current.website) ? current.website : `https://${current.website}`} target="_blank" rel="noreferrer">{current.website}</a> : <span className="na">{NA}</span>}</dd>
                    <dt>Store hours</dt><dd>{val(current.storeHours, "Not Yet Verified")}</dd>
                    <dt>Assigned employee</dt><dd>{name} ({e.employeeNo})</dd><dt>Participation</dt><dd>{PARTICIPATION[current.participation]}</dd>
                    <dt>Location check</dt><dd>{VERIFY[current.verifyStatus]}</dd>
                    {current.notes && <><dt>Notes</dt><dd>{current.notes}</dd></>}
                  </dl>
                </section>
                <section className="card" aria-labelledby="h-points">
                  <h3 id="h-points">What participating businesses need to know</h3>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>{(c?.talkingPoints ?? []).map((p) => <li key={p}>{p}</li>)}</ul>
                  {c?.instructions && <details className="sec"><summary>Caller instructions</summary><div className="script sm">{c.instructions}</div></details>}
                </section>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <CallReportForm key={current.id} b={current} employeeName={`${name} (${e.employeeNo})`} employeeTz={e.timeZone} nowDate={nowDate} nowTime={nowTime} campaignName={c?.name ?? ""} disabled={blocked} />
                {history.length > 0 && (
                  <section className="card"><h3>Earlier call reports ({history.length})</h3>
                    {history.map((r) => (
                      <details key={r.id} className="sec"><summary>{r.submittedAt.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {OUTCOMES[r.outcome]} · {r.employeeName}</summary>
                        <div className="sm" style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                          <span>Report {r.reportNo} · {VERIFY[r.verifyStatus]}</span>
                          {r.contactName && <span>Spoke with {r.contactName}{r.contactPosition ? ` (${POSITIONS[r.contactPosition]})` : ""}</span>}
                          <span>Placement: {PLACEMENT[r.placement]} · Promotion: {PROMO_ANSWER[r.promo]}</span>
                          {r.notes && <span className="script">{r.notes}</span>}
                          {r.followUp && r.callbackAt && <span>Callback: {r.callbackAt.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Texas time</span>}
                        </div>
                      </details>
                    ))}
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
