import Link from "next/link";
import { SupporterAddLink } from "./SupporterViews";
import QRCode from "qrcode";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import type { FieldActor } from "@/lib/team";
import { centralToday, dayLabel } from "@/lib/field-tasks";
import { abs } from "@/lib/public/site";
import { dropoffsFor, materials, deliveryLine } from "@/lib/field-spots";
import {
  BUSINESS_TYPES, CONTACT_METHODS, MATERIALS, PICKABLE, RECOGNITION, STAGES, ensureLocationCodes, placementPerformance, posterCampaigns, rollUp, shownStage,
} from "@/lib/placements";
import { PlacementFields, stageTag } from "./SpotViews";
import { extendPlacement, markDropoffRemoved, markDropoffUp, recordAgreement, updatePlacement } from "@/app/spot-actions";
import { savePosterCampaign, setPosterCampaignStatus } from "@/app/admin/poster-actions";

/** Community placements — one placement's record, and the results report (2026-12-01, owner). Shared by /admin/field and /outreach. */
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const ago = (d: string | Date) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" });

export async function PlacementDetail({ actor, base, id }: { actor: FieldActor; base: string; id: string }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return <div className="card warn small">Not found.</div>;
  await ensureLocationCodes();
  const [d] = await dropoffsFor(actor.scope, undefined, id);
  if (!d) return <div className="card warn small">This placement isn&apos;t in your area. <Link className="link" href={`${base}/dropoffs`}>Back</Link></div>;
  const today = centralToday();
  const st = shownStage(d, today);
  const owner = !actor.assistant;
  const qr = await QRCode.toDataURL(abs(`/d/${d.qrCode}`), { margin: 1, width: 300 });
  const perf = (await placementPerformance(actor.scope)).find((p) => p.id === d.id);
  return (
    <div className="col" style={{ gap: 18 }}>
      <Link className="link xs" href={`${base}/dropoffs`}>← Community placements</Link>
      <section className="card" style={{ gap: 8 }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><span className="eyebrow">{d.locationCode ?? "—"}{d.category ? ` · ${BUSINESS_TYPES[d.category] ?? d.category}` : ""}</span>{stageTag(st)}</div>
        <h2 className="disp h2" style={{ margin: 0 }}>{d.name}</h2>
        <span className="small">{d.address ?? d.city ?? "—"}</span>
        <span className="xs muted">{[d.phone, d.contactEmail, d.decisionMaker && `Decides: ${d.decisionMaker}`].filter(Boolean).join(" · ") || "No contact details yet"}{actor.scope === null && d.owner ? ` · ${d.owner}'s area` : ""}</span>
        {d.approachedOn && <span className="xs muted">Approached {dayLabel(d.approachedOn)}{d.contactMethod ? ` · ${CONTACT_METHODS[d.contactMethod] ?? d.contactMethod}` : ""}{d.followUpOn ? ` · follow up ${dayLabel(d.followUpOn)}` : ""}</span>}
        {d.declineReason && <p className="p small" style={{ margin: 0 }}><b>Why no:</b> {d.declineReason}</p>}
        {["approved", "up", "removed"].includes(d.status) && <p className="p small" style={{ margin: 0 }}><b>Materials:</b> {materials(d) || (d.material ? MATERIALS[d.material] : "—")} · {deliveryLine(d, dayLabel)}</p>}
        {d.headline && <p className="p small" style={{ margin: 0 }}><b>Headline:</b> {d.headline}{d.material ? ` · ${MATERIALS[d.material] ?? d.material}` : ""}</p>}
        {(d.startOn || d.endOn) && <p className="p small" style={{ margin: 0 }}><b>Placement:</b> {d.startOn ? dayLabel(d.startOn) : "—"} → {d.endOn ? dayLabel(d.endOn) : "until they ask"}{d.extendedAt ? " (extended)" : ""}{d.removedOn ? ` · removed ${dayLabel(d.removedOn)}` : ""}{d.earlyRemovalOk ? " · they can ask us to take it down early" : ""}</p>}
        <span className="xs muted">Public thank-you: {d.recognitionOk ? (d.recognition.length ? d.recognition.map((r) => RECOGNITION[r] ?? r).join(", ") : "yes") : "no"}</span>
        {d.feedback && <p className="p xs" style={{ margin: 0, whiteSpace: "pre-wrap" }}>Feedback: {d.feedback}</p>}
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          {d.status === "approved" && <form action={markDropoffUp}><input type="hidden" name="id" value={d.id} /><button className="btn sm" type="submit" style={{ width: "auto" }}>Mark installed (it&apos;s up)</button></form>}
          {d.status !== "removed" && <form action={markDropoffRemoved}><input type="hidden" name="id" value={d.id} /><ConfirmSubmit label={d.status === "up" ? "Mark removed" : "Remove"} ask={`${d.status === "up" ? "Mark our materials at" : "Remove"} ${d.name}${d.status === "up" ? " as taken down?" : "?"}`} /></form>}
        </div>
      </section>
      {["approved", "up", "removed"].includes(d.status) && <SupporterAddLink base={base} type="placement" id={d.id} />}

      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">QR code & poster</span>
        <div className="row" style={{ gap: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="col" style={{ gap: 4, alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code for ${d.name}`} width={140} height={140} style={{ borderRadius: 8, background: "#fff" }} />
            <a className="link xs" href={qr} download={`nearest-qr-${(d.locationCode ?? d.name).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download QR</a>
          </div>
          <div className="col" style={{ gap: 6 }}>
            <a className="btn ghost sm" style={{ width: "auto" }} href={`/print/placement/${d.id}?size=card`} target="_blank" rel="noreferrer">Print 5 × 7 counter card</a>
            <a className="btn ghost sm" style={{ width: "auto" }} href={`/print/placement/${d.id}?size=letter`} target="_blank" rel="noreferrer">Print 8.5 × 11 poster</a>
            <span className="xs muted">Every poster at this business can use this one QR. A second location of the same business gets its own placement and QR.</span>
          </div>
        </div>
        {perf && <div className="kpis">{[["Scans", perf.scans], ["Votes", perf.votes], ["Accounts", perf.registered], ["Discounts added", perf.rewards], ["Discounts used", perf.redeemed], ["Bookings", perf.bookings]].map(([l, v]) => <div key={l as string} className="kpi"><span className="xs muted">{l}</span><b>{v}</b></div>)}</div>}
      </section>

      {d.status === "up" && (
        <section className="card" style={{ gap: 10 }}>
          <span className="eyebrow">Take-down day</span>
          <span className="xs muted">There&apos;s no set time frame — it stays up until the business asks us to take it down. Only add a day if they gave one; a take-down task is made for it. Leave it blank to remove the day.</span>
          <ActionForm action={extendPlacement} submitLabel="Save" buttonClass="btn ghost sm">
            <input type="hidden" name="id" value={d.id} />
            <div className="grid2"><F label="Day they asked us to take it down"><input name="endOn" type="date" min={today} defaultValue={d.endOn ?? ""} /></F><F label="Note"><input name="note" maxLength={300} placeholder="Manager wants it down before the holidays" /></F></div>
          </ActionForm>
        </section>
      )}

      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Placement approval</span>
        {d.agreementAt ? <p className="p small" style={{ margin: 0 }}>Approved by <b>{d.agreementName}</b> on {ago(d.agreementAt)}.</p> : <p className="p small" style={{ margin: 0 }}>Not recorded yet.</p>}
        <details><summary className="link small">{d.agreementAt ? "Update the approval" : "Record their approval"}</summary>
          <ActionForm action={recordAgreement} submitLabel="Save approval">
            <input type="hidden" name="id" value={d.id} />
            <p className="p xs" style={{ margin: 0 }}>Temporary promotional placement: {d.name} lets Nearest display {d.material ? MATERIALS[d.material] : "our materials"}{d.placement ? ` (${d.placement.toLowerCase()})` : ""} from the start day below until the business asks for it to be removed (or the take-down day below, if they gave one). There&apos;s no charge and no payment either way. Nearest provides the materials and removes them at the end. The business can ask for early removal at any time. A poster doesn&apos;t mean the business endorses Nearest.</p>
            <div className="grid2">
              <F label="Approved by (typed name = their signature)"><input name="signedName" required maxLength={100} defaultValue={d.agreementName ?? d.approverName ?? ""} /></F>
              <F label="Start day"><input name="startOn" type="date" defaultValue={d.startOn ?? ""} /></F>
              <F label="Take-down day (only if they gave one)"><input name="endOn" type="date" defaultValue={d.endOn ?? ""} /></F>
            </div>
            <label className="check small"><input type="checkbox" name="earlyRemovalOk" defaultChecked={d.earlyRemovalOk} /> They can ask us to take it down early</label>
            <label className="check small"><input type="checkbox" name="recognitionOk" defaultChecked={d.recognitionOk} /> They&apos;re OK with being thanked publicly</label>
            <label className="check small"><input type="checkbox" name="confirm" /> They approved this placement (in person, by phone or in writing)</label>
          </ActionForm>
        </details>
      </section>

      {d.status !== "removed" && (
        <section className="card" style={{ gap: 10 }}>
          <span className="eyebrow">Edit</span>
          <ActionForm action={updatePlacement} submitLabel="Save">
            <input type="hidden" name="id" value={d.id} />
            <div className="grid2">
              {!["up", "removed"].includes(d.status) && <F label="Status"><select name="status" defaultValue={d.status}>{PICKABLE.map((k) => <option key={k} value={k}>{STAGES[k]}</option>)}</select></F>}
              <F label="Who said yes (name and title)"><input name="approver" maxLength={100} defaultValue={d.approverName} /></F>
              <F label="Their phone or email"><input name="contact" maxLength={120} defaultValue={d.approverContact ?? ""} /></F>
              <F label="Where it goes"><input name="placement" maxLength={60} defaultValue={d.placement ?? ""} /></F>
            </div>
            <PlacementFields d={d} />
            <F label="Notes"><textarea name="notes" maxLength={1000} defaultValue={d.notes ?? ""} /></F>
          </ActionForm>
          {!owner && <span className="xs muted">Installed, extended and removed are set with the buttons above.</span>}
        </section>
      )}
    </div>
  );
}

/** Results by placement, city, business type, distributor, poster type and headline — date filter + CSV export. */
export async function PlacementsReport({ actor, base, from, to }: { actor: FieldActor; base: string; from?: string; to?: string }) {
  const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : undefined, t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : undefined;
  const today = centralToday();
  const [rows, camps, owners] = await Promise.all([
    placementPerformance(actor.scope, f, t), posterCampaigns(actor.scope),
    actor.scope === null ? db.execute(sql`select u.id, u.first_name as name from admin_members m join users u on u.id = m.user_id where m.role = 'OWNER' and m.active order by u.first_name`).then((r) => r.rows as { id: string; name: string }[]) : Promise.resolve([]),
  ]);
  const stage = (r: (typeof rows)[number]) => shownStage({ status: r.status, endOn: r.endOn, extendedAt: r.extendedAt, deliverOn: r.deliverOn }, today);
  const yes = rows.filter((r) => ["approved", "up", "removed"].includes(r.status));
  const sum = (k: "scans" | "votes" | "registered" | "rewards" | "redeemed" | "bookings") => rows.reduce((a, r) => a + r[k], 0);
  const kpis: [string, number][] = [
    ["Businesses approached", rows.length], ["Approved", yes.length], ["Active", rows.filter((r) => ["up", "extended"].includes(stage(r))).length],
    ["Take-down day passed", rows.filter((r) => stage(r) === "expired").length], ["Removed", rows.filter((r) => r.status === "removed").length],
    ["QR scans", sum("scans")], ["Votes", sum("votes")], ["Accounts", sum("registered")], ["Discounts added", sum("rewards")], ["Discounts used", sum("redeemed")], ["Bookings", sum("bookings")],
  ];
  const groups: [string, ReturnType<typeof rollUp>][] = [
    ["City", rollUp(yes, (r) => r.city ?? "")], ["Business type", rollUp(yes, (r) => (r.category ? BUSINESS_TYPES[r.category] ?? r.category : ""))],
    ...(actor.scope === null ? [["Distributor", rollUp(yes, (r) => r.distributor ?? "")] as [string, ReturnType<typeof rollUp>]] : []),
    ["Poster type", rollUp(yes, (r) => (r.material ? MATERIALS[r.material] ?? r.material : ""))], ["Headline", rollUp(yes, (r) => r.headline ?? "")],
  ];
  const q = new URLSearchParams({ ...(f ? { from: f } : {}), ...(t ? { to: t } : {}) }).toString();
  return (
    <div className="col" style={{ gap: 18 }}>
      <Link className="link xs" href={`${base}/dropoffs`}>← Community placements</Link>
      <section className="card" style={{ gap: 10 }}>
        <form className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <F label="Votes from"><input name="from" type="date" defaultValue={f ?? ""} /></F>
          <F label="to"><input name="to" type="date" defaultValue={t ?? ""} /></F>
          <button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Show</button>
          <a className="btn ghost sm" style={{ width: "auto" }} href={`/api/field/placements${q ? `?${q}` : ""}`}>Download CSV</a>
        </form>
        <div className="kpis">{kpis.map(([l, v]) => <div key={l} className="kpi"><span className="xs muted">{l}</span><b>{v}</b></div>)}</div>
        <span className="xs muted">A scan isn&apos;t a vote, a vote isn&apos;t an account, and an account isn&apos;t a booking — each is counted on its own. Dates filter votes and what came after them.</span>
      </section>

      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">By location</span>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Business</th><th>City</th>{actor.scope === null && <th>Distributor</th>}<th>Status</th><th>Dates</th><th className="num">Scans</th><th className="num">Votes</th><th className="num">Accounts</th><th className="num">Discounts</th></tr></thead>
          <tbody>{yes.map((r) => (
            <tr key={r.id}><td><Link className="link b" href={`${base}/dropoffs/${r.id}`}>{r.name}</Link><div className="xs muted">{r.locationCode}</div></td><td className="small">{r.city ?? "—"}</td>{actor.scope === null && <td className="small">{r.distributor ?? "—"}</td>}
              <td>{stageTag(stage(r))}</td><td className="xs">{r.startOn ? dayLabel(r.startOn) : "—"} → {r.endOn ? dayLabel(r.endOn) : "until they ask"}</td>
              <td className="num">{r.scans}</td><td className="num">{r.votes}</td><td className="num">{r.registered}</td><td className="num">{r.rewards}</td></tr>
          ))}</tbody></table></div>
      </section>

      {groups.map(([title, g]) => (
        <section key={title} className="card" style={{ gap: 8 }}>
          <span className="eyebrow">By {title.toLowerCase()}</span>
          <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>{title}</th><th className="num">Places</th><th className="num">Scans</th><th className="num">Votes</th><th className="num">Accounts</th><th className="num">Discounts</th></tr></thead>
            <tbody>{g.map((x) => <tr key={x.label}><td className="small">{x.label}</td><td className="num">{x.places}</td><td className="num">{x.scans}</td><td className="num">{x.votes}</td><td className="num">{x.registered}</td><td className="num">{x.rewards}</td></tr>)}</tbody></table></div>
        </section>
      ))}

      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Poster discounts</span>
        <p className="p xs" style={{ margin: 0 }}>Each distributor&apos;s posters have their own 16-digit number with code 777 and their own number of discounts — never taken from the GRANTED cards. Students who scan get it added automatically; the number + 777 also work typed in at usenearest.com/card. One discount voucher per student.</p>
        {camps.length === 0 && <span className="small muted">None set up yet.</span>}
        {camps.map((c) => (
          <div key={c.id} className="card" style={{ gap: 6 }}>
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><b className="small">{c.distributor ?? "—"} · ${(c.amountCents / 100).toFixed(0)} off</b><span className={`tag ${c.status === "active" ? "ok" : ""}`}>{c.status === "active" ? "On" : "Off"}</span></div>
            <span className="small">{c.number.replace(/(\d{4})(?=\d)/g, "$1 ")} · code {c.code} · {c.claimed} claimed of {c.count} · valid thru {new Date(c.validThru).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "2-digit", year: "2-digit" })}</span>
            {actor.main && (
              <>
                <form action={setPosterCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="on" value={c.status === "active" ? "0" : "1"} /><button className="link xs" type="submit">{c.status === "active" ? "Turn off" : "Turn back on"}</button></form>
                <details><summary className="link xs">Edit</summary>
                  <ActionForm action={savePosterCampaign} submitLabel="Save" buttonClass="btn ghost sm">
                    <input type="hidden" name="id" value={c.id} />
                    <div className="grid3"><F label="$ off"><input name="amount" type="number" min={5} max={40} defaultValue={c.amountCents / 100} disabled={c.claimed > 0} /></F>
                      <F label="How many"><input name="count" type="number" min={Math.max(1, c.claimed)} defaultValue={c.count} /></F>
                      <F label="Valid thru (month)"><input name="validThru" type="month" defaultValue={new Date(c.validThru).toLocaleDateString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 7)} /></F></div>
                    {c.claimed > 0 && <input type="hidden" name="amount" value={c.amountCents / 100} />}
                  </ActionForm>
                </details>
              </>
            )}
          </div>
        ))}
        {actor.main && (
          <details><summary className="link small">+ Set up a distributor&apos;s poster discount</summary>
            <ActionForm action={savePosterCampaign} submitLabel="Set it up">
              <div className="grid2">
                <F label="Distributor"><select name="distributorId" required defaultValue="">{[<option key="" value="">Choose…</option>, ...owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)]}</select></F>
                <F label="$ off a service ($5–$40)"><input name="amount" type="number" min={5} max={40} required placeholder="10" /></F>
                <F label="How many discounts"><input name="count" type="number" min={1} max={100000} required placeholder="500" /></F>
                <F label="Valid thru (month — blank = a year from now)"><input name="validThru" type="month" /></F>
              </div>
              <span className="xs muted">Nearest makes the 16-digit number; the code is always 777.</span>
            </ActionForm>
          </details>
        )}
      </section>
    </div>
  );
}
