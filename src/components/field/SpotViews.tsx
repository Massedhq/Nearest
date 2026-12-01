import Link from "next/link";
import QRCode from "qrcode";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { Uploader } from "@/components/Uploader";
import { getSettings } from "@/lib/settings";
import { ownerFirstName, type FieldActor } from "@/lib/team";
import { dayLabel, centralToday, addDays } from "@/lib/field-tasks";
import { ackedSections, fill, SECTIONS } from "@/lib/orientation";
import { abs } from "@/lib/public/site";
import {
  AGES, AUDIENCE, DELIVERY, PLACEMENTS, POSTER_SIZES, SPOT_KINDS, WORTH_A_VISIT, deliveryLine, dropoffsFor, materials, packList, spotsFor, type DropoffRow,
} from "@/lib/field-spots";
import { BUSINESS_TYPES, CONTACT_METHODS, HEADLINES, MATERIALS, PICKABLE, RECOGNITION, STAGES, ensureLocationCodes, placementDays, posterCampaigns, shownStage } from "@/lib/placements";
import { ackSection, addDropoffPhoto, askOrientationQuestion, markDropoffRemoved, markDropoffUp, removeSpot, saveDropoff, saveSpot } from "@/app/spot-actions";

/** Orientation, Spots & events and Marketing drop-offs screens (2026-11-29, owner) — shared by /outreach and /admin/field. */
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const day = (d: string | Date) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric" });
const when = (d: string | Date) => new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const audTag = (a: string) => <span className={`tag ${a === "students" ? "warn" : a === "pros" ? "ok" : ""}`}>{AUDIENCE[a] ?? a}</span>;

/* ───────────── Start here ───────────── */

function SectionBody({ sec, boss, days }: { sec: (typeof SECTIONS)[number]; boss: string; days: number }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      {sec.quote && <p className="p b" style={{ borderLeft: "3px solid currentColor", borderRadius: 0, paddingLeft: 10, margin: 0 }}>{sec.quote}</p>}
      {sec.paras.map((p, i) => <p key={i} className="p small" style={{ margin: 0 }}>{fill(p, boss, days)}</p>)}
      {sec.list && <ul className="small" style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>{sec.list.map((x, i) => <li key={i}>{fill(x, boss, days)}</li>)}</ul>}
    </div>
  );
}

/** The assistant's orientation: one section at a time, "I understand" opens the next. `preview` = an owner reading it. */
export async function StartHere({ actor, userId, preview = false, done }: { actor: FieldActor; userId: string | null; preview?: boolean; done?: boolean }) {
  const [boss, s, acked] = await Promise.all([ownerFirstName(actor.ownerId), getSettings(), userId ? ackedSections(userId) : Promise.resolve(new Map<string, Date>())]);
  const days = Number(s["vouchers.release_unverified_days"] ?? 30) || 30;
  const next = preview ? -1 : SECTIONS.findIndex((x) => !acked.has(x.id));
  const count = SECTIONS.filter((x) => acked.has(x.id)).length;
  return (
    <div className="col" style={{ gap: 14 }}>
      <section className="card" style={{ gap: 8 }}>
        <span className="eyebrow">Start here — how Nearest works</span>
        {preview
          ? <p className="p small" style={{ margin: 0 }}>This is exactly what your assistants read before their workspace opens. Each section ends with &quot;I understand&quot;; you see their progress on My assistants.</p>
          : <>
              <div style={{ height: 8, borderRadius: 99, background: "rgba(0,0,0,.08)", overflow: "hidden" }}><div style={{ width: `${Math.round((count / SECTIONS.length) * 100)}%`, height: "100%", background: "#1D9E75" }} /></div>
              <span className="xs muted">{count} of {SECTIONS.length} sections done{count < SECTIONS.length ? " · Today, Tasks and the rest of your workspace open when you finish." : ""}</span>
            </>}
      </section>
      {done && <div className="card ok small"><p className="p" style={{ margin: 0 }}><b>You&apos;re all set.</b> {boss} can see you finished. You can reread any section here anytime from How Nearest works in your menu.</p></div>}
      {SECTIONS.map((sec, i) => {
        const ok = acked.has(sec.id);
        if (preview || ok) return (
          <details key={sec.id} className="card" style={{ gap: 6 }} open={preview && i === 0}>
            <summary className="row" style={{ gap: 8, cursor: "pointer", listStyle: "none" }}>{!preview && <span className="tag ok">I understand</span>}<b className="small">{i + 1}. {sec.title}</b></summary>
            <div style={{ marginTop: 10 }}><SectionBody sec={sec} boss={boss} days={days} /></div>
          </details>
        );
        if (i === next) return (
          <section key={sec.id} id="next" className="card" style={{ gap: 12, borderWidth: 2 }}>
            <span className="eyebrow">Section {i + 1} of {SECTIONS.length}</span>
            <h2 className="disp h2" style={{ margin: 0 }}>{sec.title}</h2>
            <SectionBody sec={sec} boss={boss} days={days} />
            <form action={ackSection}><input type="hidden" name="section" value={sec.id} /><button className="btn" type="submit" style={{ width: "auto" }}>I understand</button></form>
            <details><summary className="link small">I have a question</summary>
              <ActionForm action={askOrientationQuestion} submitLabel={`Send to ${boss}`} buttonClass="btn ghost sm">
                <input type="hidden" name="section" value={sec.id} />
                <F label={`Your question for ${boss}`}><textarea name="q" required maxLength={1000} placeholder="Do we give cards to churches outside our area?" /></F>
              </ActionForm>
            </details>
          </section>
        );
        return <div key={sec.id} className="card small muted" style={{ opacity: 0.6 }}>{i + 1}. {sec.title}</div>;
      })}
    </div>
  );
}

/* ───────────── Spots & events ───────────── */

export async function SpotsView({ actor }: { actor: FieldActor }) {
  const rows = await spotsFor(actor.scope);
  const owner = !actor.assistant;
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Where people gather</span>
        <p className="p small" style={{ margin: 0 }}>Places that aren&apos;t an organization you&apos;d call: skating rinks, malls, parks, games, youth nights and one-time events, plus where professionals shop, train and meet (beauty supply stores, cosmetology schools, expos). {owner ? "Votes nearby show where a pop-up or visit is worth it." : "You scout and write it down. You don't approach students."}</p>
        <details><summary className="link small">+ Add a spot or event</summary>
          <ActionForm action={saveSpot} submitLabel="Save spot">
            <div className="grid2">
              <F label="Name"><input name="name" required maxLength={120} placeholder="Main Event Allen" /></F>
              <F label="Who's there"><select name="audience" defaultValue="students">{Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
              <F label="Kind of place"><select name="kind" defaultValue="rink">{Object.entries(SPOT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
              <F label="Ages"><select name="ages" defaultValue="high_school">{Object.entries(AGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
              <F label="Street address (optional)"><input name="street" maxLength={160} placeholder="1 Main St" /></F>
              <F label="City"><input name="city" required maxLength={80} placeholder="Allen" /></F>
              <F label="State"><input name="state" defaultValue="TX" maxLength={2} /></F>
              <F label="ZIP (optional)"><input name="zip" inputMode="numeric" maxLength={10} /></F>
              <F label="Busy days and times"><input name="when" maxLength={160} placeholder="Fri and Sat, 7–11 PM" /></F>
              <F label="One-time event: date"><input name="eventDate" type="date" /></F>
              <F label="Event start time"><input name="eventTime" type="time" /></F>
              <F label="How you heard about it"><input name="source" maxLength={300} placeholder="Teen worker at the Allen YMCA" /></F>
            </div>
            <F label="Notes"><textarea name="notes" maxLength={1000} placeholder="Kids go every weekend after the games." /></F>
          </ActionForm>
        </details>
      </section>
      {rows.length === 0 && <div className="card small muted">No spots yet.</div>}
      {rows.map((r) => (
        <section key={r.id} className="card" style={{ gap: 6 }}>
          <div className="row between" style={{ alignItems: "flex-start", gap: 10 }}>
            <div className="col" style={{ gap: 2, minWidth: 0 }}>
              <b>{r.name}</b>
              <span className="xs muted">{SPOT_KINDS[r.kind] ?? r.kind} · {r.city ?? "—"} · {r.eventAt ? when(r.eventAt) : r.whenText ?? "—"}</span>
              {r.address && <span className="xs muted">{r.address}</span>}
            </div>
            <div className="col" style={{ alignItems: "flex-end", gap: 0 }}><b style={{ fontSize: 20 }}>{r.votes}</b><span className="xs muted">votes nearby</span></div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>{audTag(r.audience)}{r.ages && <span className="tag">{AGES[r.ages]}</span>}{r.votes >= WORTH_A_VISIT && <span className="tag warn">Worth a visit</span>}{actor.scope === null && r.owner && <span className="tag">{r.owner}&apos;s area</span>}</div>
          {(r.source || r.notes) && <p className="p xs" style={{ margin: 0 }}>{[r.source && `Heard from: ${r.source}`, r.notes].filter(Boolean).join(" · ")}</p>}
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="xs muted">Added by {r.by ?? "—"} · {day(r.createdAt)}</span>
            {owner && <Link className="link xs" href="/admin/field/popups">Plan a pop-up here</Link>}
            <form action={removeSpot}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label="Remove" ask={`Remove ${r.name}?`} /></form>
          </div>
        </section>
      ))}
    </div>
  );
}

/* ───────────── Community placements (marketing drop-offs) ───────────── */

const STAGE_TAG: Record<string, string> = { prospect: "", contacted: "", follow_up: "warn", declined: "bad", approved: "warn", scheduled: "warn", up: "ok", extended: "ok", expired: "bad", removed: "" };
export const stageTag = (st: string) => <span className={`tag ${STAGE_TAG[st] ?? ""}`}>{STAGES[st] ?? st}</span>;

/** Business details + outreach + poster fields — shared by the add form and the placement's edit form. */
export function PlacementFields({ d }: { d?: Partial<DropoffRow> }) {
  return (
    <>
      <div className="grid2">
        <F label="Business type"><select name="category" defaultValue={d?.category ?? ""}><option value="">Choose…</option>{Object.entries(BUSINESS_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Business phone"><input name="phone" maxLength={40} defaultValue={d?.phone ?? ""} /></F>
        <F label="Contact email"><input name="contactEmail" type="email" maxLength={120} defaultValue={d?.contactEmail ?? ""} /></F>
        <F label="Who decides (owner / manager)"><input name="decisionMaker" maxLength={100} defaultValue={d?.decisionMaker ?? ""} placeholder="Jay, owner" /></F>
        <F label="Day approached"><input name="approachedOn" type="date" defaultValue={d?.approachedOn ?? centralToday()} /></F>
        <F label="How"><select name="method" defaultValue={d?.contactMethod ?? "in_person"}>{Object.entries(CONTACT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Follow-up day (if they said check back)"><input name="followUpOn" type="date" defaultValue={d?.followUpOn ?? ""} /></F>
        <F label="Why they said no (if declined)"><input name="declineReason" maxLength={300} defaultValue={d?.declineReason ?? ""} /></F>
        <F label="What goes up"><select name="material" defaultValue={d?.material ?? "card_5x7"}>{Object.entries(MATERIALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Poster headline"><select name="headline" defaultValue={d?.headline ?? HEADLINES[0]}>{HEADLINES.map((h) => <option key={h} value={h}>{h}</option>)}</select></F>
      </div>
      <label className="check small"><input type="checkbox" name="recognitionOk" defaultChecked={!!d?.recognitionOk} /> They&apos;re OK with Nearest thanking them publicly (Nearest Community Supporter)</label>
      <div className="row small" style={{ gap: 12, flexWrap: "wrap" }}>{Object.entries(RECOGNITION).map(([k, v]) => <label key={k} className="check xs"><input type="checkbox" name="recognition" value={k} defaultChecked={!!d?.recognition?.includes(k)} /> {v}</label>)}</div>
      <span className="xs muted">Only if they said yes to being thanked. A poster on their wall never means they endorse Nearest.</span>
      <F label="What they said (feedback)"><textarea name="feedback" maxLength={1000} defaultValue={d?.feedback ?? ""} /></F>
    </>
  );
}

function DropoffForm({ owner, boss }: { owner: boolean; boss: string }) {
  return (
    <ActionForm action={saveDropoff} submitLabel={owner ? "Save" : "Save it"}>
      <div className="grid2">
        <F label="Where things stand"><select name="status" defaultValue="approved">{PICKABLE.map((k) => <option key={k} value={k}>{STAGES[k]}</option>)}</select></F>
        <F label="Business name"><input name="name" required maxLength={120} placeholder="Kung Fu Tea" /></F>
        <F label="Who it reaches"><select name="audience" defaultValue="students">{Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Street address"><input name="street" maxLength={160} placeholder="221 Main St" /></F>
        <F label="City"><input name="city" required maxLength={80} placeholder="McKinney" /></F>
        <F label="State"><input name="state" defaultValue="TX" maxLength={2} /></F>
        <F label="ZIP"><input name="zip" inputMode="numeric" maxLength={10} /></F>
        <F label="Who said yes (name and title)"><input name="approver" maxLength={100} placeholder="Jay, owner" /></F>
        <F label="Their phone or email"><input name="contact" maxLength={120} /></F>
      </div>
      <span className="xs muted">Not a yes yet? Pick Prospect, Contacted, Follow-up required or Declined — only the business name and city are needed. Approved needs the street, who said yes and what they&apos;ll take{owner ? "" : `, and ${boss} gets an alert`}.</span>
      <span className="eyebrow" style={{ marginTop: 6 }}>About the business</span>
      <PlacementFields />
      <span className="eyebrow" style={{ marginTop: 6 }}>What they&apos;ll take</span>
      <div className="grid2">
        <F label="Posters"><input name="posters" type="number" min={0} max={2000} defaultValue={1} /></F>
        <F label="Poster size"><select name="posterSize" defaultValue={POSTER_SIZES[0]}>{POSTER_SIZES.map((x) => <option key={x}>{x}</option>)}</select></F>
        <F label="Flyers"><input name="flyers" type="number" min={0} max={2000} defaultValue={0} /></F>
        <F label="Business cards"><input name="cards" type="number" min={0} max={2000} defaultValue={0} /></F>
        <F label="Counter displays"><input name="displays" type="number" min={0} max={2000} defaultValue={0} /></F>
        <F label="Where it goes"><select name="placement" defaultValue={PLACEMENTS[0]}>{PLACEMENTS.map((x) => <option key={x}>{x}</option>)}</select></F>
      </div>
      <span className="eyebrow" style={{ marginTop: 6 }}>How and when it gets there</span>
      <div className="grid2">
        <F label="How it gets there"><select name="delivery" defaultValue="we">{Object.entries(DELIVERY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Hand it to (if a specific person)"><input name="deliverTo" maxLength={100} placeholder="Maria, manager" /></F>
        <F label="A set day? (leave blank if any day)"><input name="deliverOn" type="date" /></F>
        <F label="Hours or time"><input name="when" maxLength={160} placeholder="Tue after 2 PM / any time 7 AM–10 PM" /></F>
      </div>
      <F label="Notes"><textarea name="notes" maxLength={1000} placeholder="Label the envelope 'For Jay'." /></F>
      <label className="check small"><input type="checkbox" name="permission" /> The business said yes to our materials (and it isn&apos;t a high school) — tick for Approved</label>
    </ActionForm>
  );
}

export async function DropoffsView({ actor, base }: { actor: FieldActor; base: string }) {
  const owner = !actor.assistant;
  await ensureLocationCodes();
  const today = centralToday();
  const [rows, boss, { soon }, camps] = await Promise.all([dropoffsFor(actor.scope), ownerFirstName(actor.ownerId), placementDays(), posterCampaigns(actor.scope)]);
  const waiting = rows.filter((r) => r.status === "approved"), up = rows.filter((r) => r.status === "up");
  const talking = rows.filter((r) => ["prospect", "contacted", "follow_up"].includes(r.status));
  const overdue = up.filter((r) => r.endOn && r.endOn < today), ending = up.filter((r) => r.endOn && r.endOn >= today && r.endOn <= addDays(today, soon));
  const pack = packList(waiting);
  const byCity = new Map<string, typeof waiting>();
  for (const r of waiting) byCity.set(r.city ?? "—", [...(byCity.get(r.city ?? "—") ?? []), r]);
  const shown = [...waiting, ...up];
  const qrs = new Map<string, string>(await Promise.all(shown.map(async (r) => [r.id, await QRCode.toDataURL(abs(`/d/${r.qrCode}`), { margin: 1, width: 240 })] as [string, string])));
  const onCamps = camps.filter((c) => c.status === "active");
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Vote to bring student prices to your city</span>
        <p className="p small" style={{ margin: 0 }}>Local businesses that let us put up a poster or counter card. There&apos;s no set time frame — it stays up until the business asks us to take it down. Each one gets its own QR code: students scan it, vote, and get a GRANTED discount when they create their account — nothing to type. We bring the materials and take them down whenever they ask. {owner ? "You get an alert each time an assistant saves a yes." : `${boss} gets an alert with what to bring, how and when.`} Always ask first, and no high schools.</p>
        {owner && <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <Link className="btn ghost sm" style={{ width: "auto" }} href={`${base}/dropoffs/report`}>Results & report</Link>
        </div>}
        <details><summary className="link small">+ Add a business</summary><DropoffForm owner={owner} boss={boss} /></details>
      </section>

      <section className="card" style={{ gap: 6 }}>
        <span className="eyebrow">Poster discount</span>
        {onCamps.length ? onCamps.map((c) => (
          <p key={c.id} className="p small" style={{ margin: 0 }}>{actor.scope === null ? `${c.distributor ?? "—"}: ` : ""}<b>${(c.amountCents / 100).toFixed(0)} off</b> · {Math.max(0, c.count - c.claimed)} of {c.count} left{owner ? ` · number ${c.number.replace(/(\d{4})(?=\d)/g, "$1 ")} · code ${c.code}` : ""}</p>
        )) : <p className="p small" style={{ margin: 0 }}>No poster discount is on{actor.scope === null ? "" : ` for ${boss}'s area`} — scans still count as votes, students just don&apos;t get a discount.{owner && actor.scope === null ? " Set one up on Results & report." : ""}</p>}
      </section>

      {(overdue.length > 0 || ending.length > 0) && (
        <section className="card warn" style={{ gap: 6 }}>
          <span className="eyebrow">Take-downs</span>
          {overdue.map((r) => <span key={r.id} className="small"><b>Overdue:</b> <Link className="link" href={`${base}/dropoffs/${r.id}`}>{r.name}</Link> ended {dayLabel(r.endOn!)}</span>)}
          {ending.map((r) => <span key={r.id} className="small">Ending {dayLabel(r.endOn!)}: <Link className="link" href={`${base}/dropoffs/${r.id}`}>{r.name}</Link></span>)}
        </section>
      )}

      <section className="card" style={{ gap: 10 }}>
        <span className="eyebrow">What to print and pack ({waiting.length} waiting)</span>
        <div className="grid2">
          <div className="col"><span className="xs muted">Posters</span><b style={{ fontSize: 22 }}>{pack.posters}</b><span className="xs muted">{Object.entries(pack.sizes).map(([k, v]) => `${v} × ${k}`).join(", ") || "—"}</span></div>
          <div className="col"><span className="xs muted">Business cards</span><b style={{ fontSize: 22 }}>{pack.cards}</b></div>
          <div className="col"><span className="xs muted">Flyers</span><b style={{ fontSize: 22 }}>{pack.flyers}</b></div>
          <div className="col"><span className="xs muted">Counter displays</span><b style={{ fontSize: 22 }}>{pack.displays}</b></div>
        </div>
      </section>

      {talking.length > 0 && (
        <section className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Still talking ({talking.length})</span>
          <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Business</th><th>City</th><th>Status</th><th>Follow-up</th></tr></thead>
            <tbody>{talking.map((r) => <tr key={r.id}><td><Link className="link b" href={`${base}/dropoffs/${r.id}`}>{r.name}</Link></td><td className="small">{r.city ?? "—"}</td><td>{stageTag(r.status)}</td><td className="small">{r.followUpOn ? dayLabel(r.followUpOn) : "—"}</td></tr>)}</tbody></table></div>
        </section>
      )}

      <section className="col" style={{ gap: 10 }}>
        <span className="eyebrow">Run order — waiting for materials</span>
        {waiting.length === 0 && <div className="card small muted">Nothing waiting.</div>}
        {[...byCity.entries()].map(([city, list]) => (
          <div key={city} className="col" style={{ gap: 8 }}>
            <b className="small">{city}</b>
            {list.map((r) => <DropoffCard key={r.id} r={r} qr={qrs.get(r.id)!} actor={actor} base={base} today={today} />)}
          </div>
        ))}
      </section>

      <section className="col" style={{ gap: 10 }}>
        <span className="eyebrow">Up now</span>
        {up.length === 0 && <div className="card small muted">Nothing up yet.</div>}
        {up.map((r) => <DropoffCard key={r.id} r={r} qr={qrs.get(r.id)!} actor={actor} base={base} today={today} />)}
      </section>
    </div>
  );
}

function DropoffCard({ r, qr, actor, base, today }: { r: DropoffRow; qr: string; actor: FieldActor; base: string; today: string }) {
  const mine = !actor.assistant || r.createdBy === actor.user.id;
  const st = shownStage(r, today);
  return (
    <section className="card" style={{ gap: 6 }}>
      <div className="row between" style={{ gap: 8, alignItems: "flex-start" }}>
        <div className="col" style={{ gap: 2, minWidth: 0 }}><Link className="link b" href={`${base}/dropoffs/${r.id}`}>{r.name}</Link><span className="xs muted">{r.locationCode ? `${r.locationCode} · ` : ""}{r.address}</span></div>
        <div className="row" style={{ gap: 6 }}>{audTag(r.audience)}{st === "approved" || st === "scheduled" ? <span className="tag warn">Bring materials</span> : stageTag(st)}</div>
      </div>
      <p className="p small" style={{ margin: 0 }}><b>Bring:</b> {materials(r) || (r.material ? MATERIALS[r.material] : "—")}</p>
      <p className="p small" style={{ margin: 0 }}><b>How:</b> {deliveryLine(r, dayLabel)}</p>
      <span className="xs muted">Approved by {r.approverName || "—"}{r.approverContact ? ` · ${r.approverContact}` : ""} · added by {r.by ?? "—"}{actor.scope === null && r.owner ? ` · ${r.owner}'s area` : ""}</span>
      {r.notes && <p className="p xs" style={{ margin: 0 }}>Note: {r.notes}</p>}
      <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {(r.deliveredPhoto || r.photoUrl) && <img src={r.deliveredPhoto ?? r.photoUrl!} alt="" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 10 }} />}
        <div className="col" style={{ gap: 4, alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR code for ${r.name}`} width={110} height={110} style={{ borderRadius: 8, background: "#fff" }} />
          <a className="link xs" href={qr} download={`nearest-qr-${(r.locationCode ?? r.name).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download QR</a>
          <a className="link xs" href={`/print/placement/${r.id}`} target="_blank" rel="noreferrer">Print poster</a>
        </div>
        <div className="col" style={{ gap: 2 }}>
          <span className="small"><b>{r.votes}</b> votes · {r.registered} accounts</span>
          <span className="xs muted">{r.opens} scan{r.opens === 1 ? "" : "s"}</span>
          {r.status === "up" && <span className="xs muted">Up since {r.startOn ? dayLabel(r.startOn) : "—"}{r.endOn ? ` · take down ${dayLabel(r.endOn)}` : ""}</span>}
        </div>
      </div>
      {mine && (
        <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {r.status === "approved" && <form action={markDropoffUp}><input type="hidden" name="id" value={r.id} /><button className="btn sm" type="submit" style={{ width: "auto" }}>Mark installed (it&apos;s up)</button></form>}
          <Uploader userId={actor.user.id} root="field" folder="dropoff" save={addDropoffPhoto.bind(null, r.id)} multiple={false} label={r.status === "up" ? "Add a photo of it up" : "Add a photo of the spot"} />
          <form action={markDropoffRemoved}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label={r.status === "up" ? "Mark removed" : "Remove"} ask={`${r.status === "up" ? "Mark our materials at" : "Remove"} ${r.name}${r.status === "up" ? " as taken down?" : "? Use this if they changed their mind."}`} /></form>
        </div>
      )}
    </section>
  );
}
