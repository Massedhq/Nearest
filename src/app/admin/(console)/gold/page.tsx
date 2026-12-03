import Link from "next/link";
import QRCode from "qrcode";
import { desc } from "drizzle-orm";
import { db, passCampaigns } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";
import { passCards, passReport, PASS_STATE_LABEL, type PassState } from "@/lib/pass-cards";
import { addGoldCard, changeGoldCode, createGoldCampaign, moveRemainingGifts, resolveHold, savePickup, setCardPickup, setGoldCampaignStatus, setGoldCardStatus, updateGoldCampaign, updateGoldCard } from "@/app/admin/gold-actions";
import { sql } from "drizzle-orm";
import { passPickups } from "@/db";
import { DFW_CITIES } from "@/db/dfw-cities";
import { HOLD_LABEL } from "@/lib/relay";

export const metadata = { title: "GRANTED Gold & Platinum" };
export const dynamic = "force-dynamic";

const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const num = (n: string | null) => (n ?? "").replace(/(\d{4})(?=\d)/g, "$1 ");
const ym = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 7);
const mmyy = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "2-digit", year: "2-digit" });
const TAG: Record<string, string> = { draft: "", active: "ok", paused: "warn", stopped: "bad", maxed: "warn", ended: "bad", inactive: "bad", retired: "" };
const when = (d: Date | string | null) => (d ? new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
type HoldRow = { id: string; card_id: string; seq: number; status: string; via: string; city_name: string | null; lat: number | null; lng: number | null; location_source: string | null; approved_at: string | null; first_name: string | null; email: string | null; linked_at: string; ready_at: string | null; deadline_at: string | null; pass_code: string | null; reward: string | null; expire_reason: string | null; pickup: string | null };
const CAMP_LABEL: Record<string, string> = { draft: "Draft", active: "Active", paused: "Paused", stopped: "Stopped", maxed: "Maxed out" };

/**
 * GRANTED Campaigns → GRANTED Gold (2026-12-01). MAIN OWNER ONLY (404 for anyone else; every action re-checks).
 * Campaigns (optional total limit, Valid thru, Draft / Active / Paused / Stopped / Maxed out) → physical Gold cards
 * (each: own number, code, QR, claim limit, claimed, remaining, status, scans, accounts, used). Nothing goes live by itself.
 */
export default async function GoldPage() {
  await requireMainOwner({ page: true });
  const camps = await db.select().from(passCampaigns).orderBy(desc(passCampaigns.createdAt));
  // Every pickup gets its own store QR (usenearest.com/pk/<code>) the first time this page opens.
  await db.execute(sql`update pass_pickups set qr_code = substr(md5(random()::text || id::text), 1, 12) where qr_code is null`);
  const pickups = await db.select().from(passPickups).orderBy(passPickups.cityName, passPickups.name);
  const storeQrs = new Map(await Promise.all(pickups.filter((p) => p.qrCode).map(async (p) => [p.id, await QRCode.toDataURL(abs(`/pk/${p.qrCode}`), { margin: 1, width: 320 })] as const)));
  const holds = (await db.execute(sql`select h.*, u.first_name, u.email, c.status as reward, p.name as pickup from pass_holds h join users u on u.id = h.user_id
    left join nearest_cards c on c.id = h.reward_card_id left join pass_pickups p on p.id = h.pickup_id order by h.seq`)).rows as HoldRow[];
  const cityOpts = DFW_CITIES.map((c) => c.name).sort();
  const data = await Promise.all(camps.map(async (c) => {
    const cards = await passCards(c.id);
    const qrs = new Map(await Promise.all(cards.map(async (k) => [k.id, await QRCode.toDataURL(abs(`/gc/${k.passCode}`), { margin: 1, width: 320 })] as const)));
    return { c, cards, qrs, rep: await passReport(c.id) };
  }));
  return (
    <>
      <AdminHead eyebrow="GRANTED campaigns" title="GRANTED Gold & Platinum" />
      <datalist id="dfw-cities">{cityOpts.map((n) => <option key={n} value={n} />)}</datalist>
      <div className="col" style={{ gap: 18 }}>
        <section className="card" style={{ gap: 8 }}>
          <p className="p small" style={{ margin: 0 }}>The relay — yours only. <b>Gold</b> = students (one free service each). <b>Platinum</b> = professionals (a guaranteed spot, never past 10 in a city and service). A card waits at a pickup. The student scans the store&apos;s QR, votes, signs up and verifies (school email, or school ID + live selfie — pending counts), and the employee types the store&apos;s secret number on their phone to release it (Stop 1 = the store). They tap &ldquo;Pass the card&rdquo;; the next person scans the card, votes, signs up, verifies and shares their location, then the holder taps Approve (or the next person types the 6-digit backup code). Their reward stays pending until the next person finishes. The last gift is confirmed right away. Missed time → that reward runs out, the gift goes back on the card, the card goes Inactive and you&apos;re told: put it back at a pickup and tap Activate, or move the remaining gifts to a new card in another city. Confirmed rewards are never taken back. The public map shows cities only.</p>
          <p className="xs muted" style={{ margin: 0 }}>Everything starts as a draft. A card gives rewards only while it AND its campaign are Active. Paused = no new rewards (you can resume). Stopped = ended for good. Maxed out = its limit was reached — raise the limit and tap Activate to give more. Rewards already given always stay on students&apos; accounts. Free services come from professionals&apos; one free service each — keep limits within what&apos;s available.</p>
        </section>

        {data.map(({ c, cards, qrs, rep }) => {
          const remaining = c.totalCap == null ? null : Math.max(0, c.totalCap - c.claimed);
          return (
            <section key={c.id} className="col" style={{ gap: 14 }}>
              <section className="card" style={{ gap: 10 }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><b>{c.name} <span className="chip">{c.kind === "platinum" ? "Platinum · professionals" : "Gold · students"}</span></b><span className={`tag ${TAG[c.status] ?? ""}`}>{CAMP_LABEL[c.status] ?? c.status}</span></div>
                <span className="xs muted">Pass the card within <b>{c.passHours} hours</b> · next person finishes registering within <b>{c.verifyDays} days</b> · rewards {c.pending ? <b>pending until passed</b> : <b>confirmed right away</b>}</span>
                <span className="small">Total limit: <b>{c.totalCap ?? "none"}</b> · given <b>{c.claimed}</b>{remaining != null ? <> · <b>{remaining}</b> left</> : null} · Valid thru {mmyy(c.validThru)}</span>
                {c.status !== "stopped" && (
                  <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                    {(c.status === "draft" || c.status === "paused" || c.status === "maxed") && <form action={setGoldCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="active" /><button className="btn sm" type="submit" style={{ width: "auto" }} disabled={c.status === "maxed" && remaining === 0}>{c.status === "paused" ? "Resume" : "Activate campaign"}</button></form>}
                    {c.status === "active" && <form action={setGoldCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="paused" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Pause</button></form>}
                    <form action={setGoldCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="stopped" /><ConfirmSubmit label="Stop campaign" ask="Stop this Gold campaign for good? No new rewards, and it can't be restarted. Rewards already given stay." /></form>
                  </div>
                )}
                <details><summary className="link small">Edit name, total limit or Valid thru</summary>
                  <ActionForm action={updateGoldCampaign} submitLabel="Save">
                    <input type="hidden" name="id" value={c.id} />
                    <div className="grid3"><F label="Name"><input name="name" defaultValue={c.name} maxLength={80} /></F>
                      <F label="Total limit (blank = none)"><input name="totalCap" type="number" min={Math.max(1, c.claimed)} defaultValue={c.totalCap ?? ""} /></F>
                      <F label="Valid thru (month)"><input name="validThru" type="month" defaultValue={ym(c.validThru)} /></F></div>
                    <RelayFields h={c.passHours} d={c.verifyDays} pending={c.pending} />
                  </ActionForm>
                </details>
              </section>

              <section className="card" style={{ gap: 10 }}>
                <span className="eyebrow">Results</span>
                <div className="kpis">{[["Cards", rep.cards], ["Claims available", rep.available], ["Claims used", rep.used], ["Remaining", Math.max(0, rep.available - rep.used)], ["QR scans", rep.scans], ["Votes", rep.votes], ["New accounts", rep.accounts], ["Vouchers used", rep.redeemed], ["Bookings after", rep.bookings]].map(([l, v]) => <div key={l as string} className="kpi"><span className="xs muted">{l}</span><b>{v}</b></div>)}</div>
                {rep.cities.length > 0 && <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>City</th><th className="num">Votes</th><th className="num">Accounts</th><th className="num">Vouchers</th><th className="num">Used</th></tr></thead>
                  <tbody>{rep.cities.map((x) => <tr key={x.city ?? "-"}><td>{x.city ?? "—"}</td><td className="num">{x.votes}</td><td className="num">{x.accounts}</td><td className="num">{x.vouchers}</td><td className="num">{x.redeemed}</td></tr>)}</tbody></table></div>}
                <span className="xs muted">Claims come from vouchers actually on students&apos; accounts — never from scans. Compare with your other campaigns on <Link className="link" href="/admin/live">Nearest LIVE → Votes by where they came from</Link>.</span>
              </section>

              <section className="card" style={{ gap: 10 }}>
                <span className="eyebrow">Cards</span>
                {c.status !== "stopped" && (
                  <ActionForm action={addGoldCard} submitLabel="+ Add a Gold card" buttonClass="btn ghost sm">
                    <input type="hidden" name="campaignId" value={c.id} />
                    <div className="grid3"><F label="Card name (blank = Gold 01, 02…)"><input name="label" maxLength={40} /></F>
                      <F label="Claim limit (free services this card can give)"><input name="count" type="number" min={1} max={100000} required placeholder="20" /></F>
                      <F label="4-digit code (blank = make one)"><input name="code" inputMode="numeric" maxLength={4} placeholder="8888" /></F></div>
                    <F label="Launch city"><input name="launchCity" list="dfw-cities" maxLength={80} placeholder="Lewisville" /></F>
                  </ActionForm>
                )}
                <div style={{ overflowX: "auto" }}><table className="tbl">
                  <thead><tr><th>Card</th><th>Number</th><th>Code</th><th className="num">Max</th><th className="num">Claimed</th><th className="num">Left</th><th>Status</th><th className="num">Scans</th><th className="num">Accounts</th><th className="num">Used</th></tr></thead>
                  <tbody>{cards.map((k) => {
                    const st: PassState = k.status === "stopped" ? "stopped" : k.status === "retired" ? "retired" : k.status === "inactive" ? "inactive" : k.draft ? "draft" : k.status === "paused" ? "paused" : (k.status === "maxed" || k.claimed >= k.count) ? "maxed" : "active";
                    return (<tr key={k.id}><td className="b small">{k.label}</td><td className="xs" style={{ whiteSpace: "nowrap" }}>{num(k.number)}</td><td><details><summary className="link xs">Show</summary><b>{k.code}</b></details></td>
                      <td className="num">{k.count}</td><td className="num">{k.vouchers}</td><td className="num">{Math.max(0, k.count - k.vouchers)}</td><td><span className={`tag ${TAG[st]}`}>{PASS_STATE_LABEL[st]}</span></td>
                      <td className="num">{k.scans}</td><td className="num">{k.registered}</td><td className="num">{k.redeemed}</td></tr>);
                  })}</tbody></table></div>
                {cards.map((k) => {
                  const stopped = k.status === "stopped" || k.status === "retired";
                  const chain = holds.filter((h) => h.card_id === k.id);
                  const out = chain.some((h) => h.status === "linked" || h.status === "holding");
                  return (
                    <details key={k.id} className="card"><summary className="link small">{k.label} — QR, print, status and limits</summary>
                      <div className="row" style={{ gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginTop: 8 }}>
                        <div className="col" style={{ gap: 4, alignItems: "center" }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={qrs.get(k.id)} alt={`QR code for ${k.label}`} width={120} height={120} style={{ borderRadius: 8, background: "#fff" }} />
                          <a className="link xs" href={qrs.get(k.id)} download={`granted-gold-${(k.label ?? "card").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download QR</a>
                        </div>
                        <div className="col" style={{ gap: 6, minWidth: 0 }}>
                          <span className="xs" style={{ overflowWrap: "anywhere" }}>{abs(`/gc/${k.passCode}`)}</span>
                          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><CopyText text={abs(`/gc/${k.passCode}`)} label="Copy link" /><Link className="btn ghost sm" href={`/print/gold/${k.id}`} target="_blank" style={{ width: "auto" }}>Print the card</Link></div>
                          {!stopped && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                            {(k.draft || k.status === "paused" || k.status === "maxed" || (k.status === "inactive" && !out)) && <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="active" /><button className="btn sm" type="submit" style={{ width: "auto" }} disabled={k.claimed >= k.count}>{k.status === "paused" ? "Resume" : k.status === "inactive" ? "Reactivate" : "Activate"}</button></form>}
                            {!k.draft && k.status === "active" && <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="paused" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Pause</button></form>}
                            <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="stopped" /><ConfirmSubmit label="Stop card" ask={`Stop ${k.label} for good? It can't give rewards again. Rewards already given stay.`} /></form>
                          </div>}
                          {k.status === "maxed" && k.claimed >= k.count && <span className="xs muted">Maxed out — raise the limit below, then tap Activate.</span>}
                          {!stopped && !out && <form action={setCardPickup} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                            <input type="hidden" name="id" value={k.id} />
                            <F label="Waiting at pickup"><select name="pickup" defaultValue={k.passPickupId ?? ""}><option value="">Not at a pickup</option>{pickups.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} — {p.cityName}</option>)}</select></F>
                            <button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Save pickup</button>
                          </form>}
                          {k.status === "inactive" && !out && (
                            <details><summary className="link small">Move the {k.count - k.claimed} remaining gifts to a new card</summary>
                              <ActionForm action={moveRemainingGifts} submitLabel="Retire this card and make the new one (draft)">
                                <input type="hidden" name="id" value={k.id} />
                                <div className="grid3"><F label="New launch city"><input name="launchCity" list="dfw-cities" required maxLength={80} /></F>
                                  <F label="New card name (blank = next number)"><input name="label" maxLength={40} /></F>
                                  <F label="Waiting at pickup"><select name="pickup" defaultValue=""><option value="">None yet</option>{pickups.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} — {p.cityName}</option>)}</select></F></div>
                                <span className="xs muted">This card is retired for good; its remaining gifts move — never doubled. People who already have rewards keep them. The map shows the relay continuing in the new city.</span>
                              </ActionForm>
                            </details>
                          )}
                          {chain.length > 0 && <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>#</th><th>Person</th><th>How</th><th>City</th><th>Exact spot (private)</th><th>Status</th><th>Deadline</th><th></th></tr></thead>
                            <tbody>{chain.map((h) => <tr key={h.id}><td className="num">{h.seq}</td><td className="small">{h.first_name ?? "—"}<div className="xs muted">{h.email}</div></td><td className="xs">{h.via === "release" ? `Released${h.pickup ? ` at ${h.pickup}` : ""}` : h.approved_at ? "Passed" : "Scanned — waiting for the holder's Approve"}</td><td className="small">{h.city_name ?? "Location unavailable"}</td>
                              <td className="xs">{h.lat != null && h.lng != null ? <a className="link" href={`https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lng}`} target="_blank" rel="noreferrer">{h.location_source === "pickup" ? "Store" : "Phone location"} · map</a> : "—"}</td>
                              <td className="xs">{HOLD_LABEL[h.status] ?? h.status}{h.reward ? ` · voucher ${h.reward}` : ""}{h.expire_reason ? ` — ${h.expire_reason}` : ""}{h.pass_code && h.status === "holding" ? ` · code ${h.pass_code}` : ""}</td>
                              <td className="xs">{h.status === "holding" ? when(h.deadline_at) : h.status === "linked" ? `finishing since ${when(h.linked_at)}` : "—"}</td>
                              <td>{h.status === "holding" && <form action={resolveHold}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="confirm" /><ConfirmSubmit label="Confirm anyway" ask="Confirm this person's reward now, without waiting for the next person?" /></form>}</td></tr>)}</tbody></table></div>}
                          {!stopped && <ActionForm action={updateGoldCard} submitLabel="Save" buttonClass="btn ghost sm">
                            <input type="hidden" name="id" value={k.id} />
                            <div className="grid2"><F label="Card name"><input name="label" defaultValue={k.label ?? ""} maxLength={40} /></F><F label={`Claim limit (at least ${k.claimed})`}><input name="count" type="number" min={Math.max(1, k.claimed)} defaultValue={k.count} /></F></div>
                          </ActionForm>}
                          {!stopped && <ActionForm action={changeGoldCode} submitLabel="Change code" buttonClass="btn ghost sm">
                            <input type="hidden" name="id" value={k.id} />
                            <F label="New 4-digit code (blank = make one)"><input name="code" inputMode="numeric" maxLength={4} style={{ maxWidth: 140 }} /></F>
                          </ActionForm>}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </section>
            </section>
          );
        })}

        <section className="card" style={{ gap: 10 }} id="pickups">
          <span className="eyebrow">Pickups ({pickups.length})</span>
          <span className="xs muted">Where a waiting card is handed out. Employees release it on the person&apos;s phone by typing the secret number — never share it with students or pros. &ldquo;Show on the map&rdquo; lists a business as a Gold/Platinum pickup on Nearest LIVE (only if they agreed). Owner pickups are never shown.</span>
          {pickups.map((p) => (
            <details key={p.id}><summary className="link small">{p.name} — {p.cityName}{p.kind === "owner" ? " (owner)" : ""}{p.public ? " · on the map" : ""}{p.active ? "" : " · off"}</summary>
              {p.qrCode && storeQrs.get(p.id) && (
                <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap", margin: "8px 0" }}>
                  <img src={storeQrs.get(p.id)} alt={`Store QR for ${p.name}`} width={110} height={110} style={{ borderRadius: 8, background: "#fff" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <b className="small">Store QR — put it by the counter</b>
                    <span className="xs muted">{abs(`/pk/${p.qrCode}`)}</span>
                    <span className="xs muted">Scanning it shows the store and the card waiting there → vote → account → verification → the employee releases it.</span>
                    <a className="link xs" href={storeQrs.get(p.id)} download={`store-qr-${p.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download store QR</a>
                  </div>
                </div>
              )}
              <ActionForm action={savePickup} submitLabel="Save"><input type="hidden" name="id" value={p.id} /><PickupFields p={p} /></ActionForm>
            </details>
          ))}
          <details open={pickups.length === 0}><summary className="link small">+ Add a pickup</summary>
            <ActionForm action={savePickup} submitLabel="Add pickup"><PickupFields /></ActionForm>
          </details>
        </section>

        <details className="card" open={camps.length === 0}><summary className="link small">+ Set up a Gold or Platinum campaign</summary>
          <ActionForm action={createGoldCampaign} submitLabel="Make the campaign (draft)">
            <F label="Who it's for"><select name="kind" defaultValue="gold"><option value="gold">Gold — students (free service)</option><option value="platinum">Platinum — professionals (guaranteed spot)</option></select></F>
            <div className="grid3">
              <F label="Name"><input name="name" maxLength={80} defaultValue="GRANTED Gold" /></F>
              <F label="Total limit across all cards (blank = none)"><input name="totalCap" type="number" min={1} placeholder="300" /></F>
              <F label="Valid thru (month — blank = a year from now)"><input name="validThru" type="month" /></F>
            </div>
            <RelayFields h={48} d={7} pending />
          </ActionForm>
        </details>
      </div>
    </>
  );
}

function RelayFields({ h, d, pending }: { h: number; d: number; pending: boolean }) {
  return (
    <div className="grid3">
      <F label="Hours to pass the card (24–72)"><input name="passHours" type="number" min={24} max={72} defaultValue={h} /></F>
      <F label="Days for the next person to finish registering"><input name="verifyDays" type="number" min={1} max={30} defaultValue={d} /></F>
      <label className="check small" style={{ alignSelf: "end" }}><input type="checkbox" name="pending" defaultChecked={pending} /> Rewards stay pending until the card is passed</label>
    </div>
  );
}

function PickupFields({ p }: { p?: { name: string; kind: string; street: string | null; cityName: string | null; zip: string | null; public: boolean; active: boolean } }) {
  return (
    <>
      <div className="grid3">
        <F label="Name"><input name="name" required maxLength={100} defaultValue={p?.name} /></F>
        <F label="Kind"><select name="kind" defaultValue={p?.kind ?? "business"}><option value="business">Business</option><option value="owner">Owner (you hand it out)</option></select></F>
        <F label={p ? "New secret number (blank = keep)" : "Secret number (4–8 digits)"}><input name="pin" type="password" inputMode="numeric" maxLength={8} autoComplete="off" required={!p} /></F>
        <F label="Street"><input name="street" maxLength={160} defaultValue={p?.street ?? ""} /></F>
        <F label="City"><input name="city" list="dfw-cities" required maxLength={80} defaultValue={p?.cityName ?? ""} /></F>
        <F label="ZIP"><input name="zip" maxLength={10} defaultValue={p?.zip ?? ""} /></F>
      </div>
      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <label className="check small"><input type="checkbox" name="public" defaultChecked={p?.public} /> Show on the map (business agreed)</label>
        {p && <label className="check small"><input type="checkbox" name="active" value="off" defaultChecked={!p.active} /> Turn this pickup off</label>}
      </div>
    </>
  );
}
