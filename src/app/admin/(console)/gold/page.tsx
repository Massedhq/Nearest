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
import { addGoldCard, changeGoldCode, createGoldCampaign, setGoldCampaignStatus, setGoldCardStatus, updateGoldCampaign, updateGoldCard } from "@/app/admin/gold-actions";

export const metadata = { title: "GRANTED Gold" };
export const dynamic = "force-dynamic";

const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const num = (n: string | null) => (n ?? "").replace(/(\d{4})(?=\d)/g, "$1 ");
const ym = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 7);
const mmyy = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "2-digit", year: "2-digit" });
const TAG: Record<string, string> = { draft: "", active: "ok", paused: "warn", stopped: "bad", maxed: "warn", ended: "bad" };
const CAMP_LABEL: Record<string, string> = { draft: "Draft", active: "Active", paused: "Paused", stopped: "Stopped", maxed: "Maxed out" };

/**
 * GRANTED Campaigns → GRANTED Gold (2026-12-01). MAIN OWNER ONLY (404 for anyone else; every action re-checks).
 * Campaigns (optional total limit, Valid thru, Draft / Active / Paused / Stopped / Maxed out) → physical Gold cards
 * (each: own number, code, QR, claim limit, claimed, remaining, status, scans, accounts, used). Nothing goes live by itself.
 */
export default async function GoldPage() {
  await requireMainOwner({ page: true });
  const camps = await db.select().from(passCampaigns).orderBy(desc(passCampaigns.createdAt));
  const data = await Promise.all(camps.map(async (c) => {
    const cards = await passCards(c.id);
    const qrs = new Map(await Promise.all(cards.map(async (k) => [k.id, await QRCode.toDataURL(abs(`/gc/${k.passCode}`), { margin: 1, width: 320 })] as const)));
    return { c, cards, qrs, rep: await passReport(c.id) };
  }));
  return (
    <>
      <AdminHead eyebrow="GRANTED campaigns" title="GRANTED Gold" />
      <div className="col" style={{ gap: 18 }}>
        <section className="card" style={{ gap: 8 }}>
          <p className="p small" style={{ margin: 0 }}>Student pass-along cards — yours only. A student scans a Gold card, votes, and creates their account (or signs in). Only then is one free-service voucher added and one claim used. Then they pass the card to another student. Scanning or voting alone never uses a claim. One Gold reward per student across the campaign, and the usual one free-service voucher per student still applies. Students verify only before booking.</p>
          <p className="xs muted" style={{ margin: 0 }}>Everything starts as a draft. A card gives rewards only while it AND its campaign are Active. Paused = no new rewards (you can resume). Stopped = ended for good. Maxed out = its limit was reached — raise the limit and tap Activate to give more. Rewards already given always stay on students&apos; accounts. Free services come from professionals&apos; one free service each — keep limits within what&apos;s available.</p>
        </section>

        {data.map(({ c, cards, qrs, rep }) => {
          const remaining = c.totalCap == null ? null : Math.max(0, c.totalCap - c.claimed);
          return (
            <section key={c.id} className="col" style={{ gap: 14 }}>
              <section className="card" style={{ gap: 10 }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><b>{c.name}</b><span className={`tag ${TAG[c.status] ?? ""}`}>{CAMP_LABEL[c.status] ?? c.status}</span></div>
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
                  </ActionForm>
                )}
                <div style={{ overflowX: "auto" }}><table className="tbl">
                  <thead><tr><th>Card</th><th>Number</th><th>Code</th><th className="num">Max</th><th className="num">Claimed</th><th className="num">Left</th><th>Status</th><th className="num">Scans</th><th className="num">Accounts</th><th className="num">Used</th></tr></thead>
                  <tbody>{cards.map((k) => {
                    const st: PassState = k.status === "stopped" ? "stopped" : k.draft ? "draft" : k.status === "paused" ? "paused" : (k.status === "maxed" || k.claimed >= k.count) ? "maxed" : "active";
                    return (<tr key={k.id}><td className="b small">{k.label}</td><td className="xs" style={{ whiteSpace: "nowrap" }}>{num(k.number)}</td><td><details><summary className="link xs">Show</summary><b>{k.code}</b></details></td>
                      <td className="num">{k.count}</td><td className="num">{k.vouchers}</td><td className="num">{Math.max(0, k.count - k.vouchers)}</td><td><span className={`tag ${TAG[st]}`}>{PASS_STATE_LABEL[st]}</span></td>
                      <td className="num">{k.scans}</td><td className="num">{k.registered}</td><td className="num">{k.redeemed}</td></tr>);
                  })}</tbody></table></div>
                {cards.map((k) => {
                  const stopped = k.status === "stopped";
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
                            {(k.draft || k.status === "paused" || k.status === "maxed") && <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="active" /><button className="btn sm" type="submit" style={{ width: "auto" }} disabled={k.claimed >= k.count}>{k.status === "paused" ? "Resume" : "Activate"}</button></form>}
                            {!k.draft && k.status === "active" && <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="paused" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Pause</button></form>}
                            <form action={setGoldCardStatus}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="to" value="stopped" /><ConfirmSubmit label="Stop card" ask={`Stop ${k.label} for good? It can't give rewards again. Rewards already given stay.`} /></form>
                          </div>}
                          {k.status === "maxed" && k.claimed >= k.count && <span className="xs muted">Maxed out — raise the limit below, then tap Activate.</span>}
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

        <details className="card" open={camps.length === 0}><summary className="link small">+ Set up a Gold campaign</summary>
          <ActionForm action={createGoldCampaign} submitLabel="Make the campaign (draft)">
            <div className="grid3">
              <F label="Name"><input name="name" maxLength={80} defaultValue="GRANTED Gold" /></F>
              <F label="Total limit across all cards (blank = none)"><input name="totalCap" type="number" min={1} placeholder="300" /></F>
              <F label="Valid thru (month — blank = a year from now)"><input name="validThru" type="month" /></F>
            </div>
          </ActionForm>
        </details>
      </div>
    </>
  );
}
