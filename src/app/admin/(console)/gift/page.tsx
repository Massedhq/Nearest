import Link from "next/link";
import QRCode from "qrcode";
import { desc, eq, inArray } from "drizzle-orm";
import { db, nearestCardBatches, giftLinks } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";
import { giftReport } from "@/lib/parent-gift";
import { addGiftLink, changeGiftCode, createGiftCampaign, saveCardsGiven, setGiftLinkActive, setGiftStatus, updateGiftCampaign } from "@/app/admin/gift-actions";

export const metadata = { title: "Parent Gift Referral" };
export const dynamic = "force-dynamic";

const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
const num = (n: string | null) => (n ?? "").replace(/(\d{4})(?=\d)/g, "$1 ");
const ym = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 7);
const mmyy = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "2-digit", year: "2-digit" });

/**
 * GRANTED Campaigns → Parent Gift Referral (2026-12-01). MAIN OWNER ONLY (requireMainOwner page → 404 for anyone else,
 * every action re-checks). Campaign info (own 16-digit number, 4-digit code shown only on tap, guaranteed free service,
 * how many, Valid thru), QR links per card run, results and where students are waiting for a professional.
 */
export default async function ParentGift() {
  await requireMainOwner({ page: true });
  const camps = await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.purpose, "gift")).orderBy(desc(nearestCardBatches.createdAt));
  const links = camps.length ? await db.select().from(giftLinks).where(inArray(giftLinks.batchId, camps.map((c) => c.id))).orderBy(giftLinks.createdAt) : [];
  const reports = new Map(await Promise.all(camps.map(async (c) => [c.id, await giftReport(c.id)] as const)));
  const qrs = new Map(await Promise.all(links.map(async (l) => [l.id, await QRCode.toDataURL(abs(`/g/${l.code}`), { margin: 1, width: 360 })] as const)));
  return (
    <>
      <AdminHead eyebrow="GRANTED campaigns" title="Parent Gift Referral" />
      <div className="col" style={{ gap: 18 }}>
        <section className="card" style={{ gap: 8 }}>
          <p className="p small" style={{ margin: 0 }}>Your own campaign — only you can see or change it. You hand a Parent Gift card to a parent, the parent gives it to their student, the student scans, votes, creates their account and gets a guaranteed free-service voucher. No wheel, no scratch-off. It covers one free service a participating professional picked, in full; the student still pays the deposit and booking fee. It stays on their account until they use it (or the campaign&apos;s Valid thru), even while no professional near them offers a free service yet. Verifying with their school only comes before booking.</p>
          <p className="xs muted" style={{ margin: 0 }}>Every card in a run shares one QR, so the QR isn&apos;t proof a card was handed out: claims are limited to one free-service voucher per student and by how many gifts you set. If you ever need one claim per printed card, that takes a unique code on each card — ask and it can be added.</p>
        </section>

        {camps.length === 0 && (
          <section className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Set up the campaign</span>
            <CreateForm />
          </section>
        )}

        {camps.map((c) => {
          const r = reports.get(c.id)!;
          const mine = links.filter((l) => l.batchId === c.id);
          const status = c.draft ? "Draft — not on yet" : c.status === "active" ? "On" : "Off";
          return (
            <section key={c.id} className="col" style={{ gap: 14 }}>
              <section className="card" style={{ gap: 10 }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><b>{c.name}</b><span className={`tag ${c.status === "active" && !c.draft ? "ok" : "warn"}`}>{status}</span></div>
                <div className="grid2">
                  <div className="col"><span className="xs muted">16-digit GRANTED number</span><b style={{ letterSpacing: 1 }}>{num(c.sharedNumber)}</b></div>
                  <div className="col"><span className="xs muted">Security code</span><details><summary className="link small">Show code</summary><b style={{ fontSize: 20 }}>{c.sharedCode}</b></details></div>
                  <div className="col"><span className="xs muted">Reward</span><span className="small">Guaranteed free service (the professional&apos;s designated free service, in full)</span></div>
                  <div className="col"><span className="xs muted">Gifts</span><span className="small"><b>{c.claimed}</b> claimed of {c.count} · <b>{Math.max(0, c.count - c.claimed)}</b> left</span></div>
                  <div className="col"><span className="xs muted">Valid thru</span><span className="small">{mmyy(c.validThru)}</span></div>
                  <div className="col"><span className="xs muted">Owner</span><span className="small">You</span></div>
                </div>
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <form action={setGiftStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="on" value={c.status === "active" && !c.draft ? "0" : "1"} />
                    <button className="btn sm" type="submit" style={{ width: "auto" }} disabled={!mine.length && !(c.status === "active" && !c.draft)}>{c.status === "active" && !c.draft ? "Turn off" : "Turn on"}</button></form>
                  {!mine.length && <span className="xs muted">Add a QR link below before turning it on.</span>}
                </div>
                <details><summary className="link small">Edit how many, Valid thru or name</summary>
                  <ActionForm action={updateGiftCampaign} submitLabel="Save">
                    <input type="hidden" name="id" value={c.id} />
                    <div className="grid3"><F label="Name"><input name="name" defaultValue={c.name} maxLength={80} /></F>
                      <F label="How many gifts"><input name="count" type="number" min={Math.max(1, c.claimed)} defaultValue={c.count} /></F>
                      <F label="Valid thru (month)"><input name="validThru" type="month" defaultValue={ym(c.validThru)} /></F></div>
                  </ActionForm>
                </details>
                <details><summary className="link small">Change the security code</summary>
                  <ActionForm action={changeGiftCode} submitLabel="Change code">
                    <input type="hidden" name="id" value={c.id} />
                    <F label="New 4-digit code (blank = make one for me)"><input name="code" inputMode="numeric" maxLength={4} placeholder="7777" style={{ maxWidth: 160 }} /></F>
                    <span className="xs muted">Students who already claimed keep their gift. Cards printed with the old code stop working when typed in by hand — the QR keeps working.</span>
                  </ActionForm>
                </details>
              </section>

              <section className="card" style={{ gap: 10 }}>
                <span className="eyebrow">Results</span>
                <div className="kpis">
                  {[["Cards handed out", r.cardsGiven], ["QR scans", r.scans], ["Votes", r.votes], ["Accounts", r.accounts], ["Gifts added", r.assigned], ["Waiting for a professional", r.waiting], ["Used", r.redeemed], ["Left", Math.max(0, c.count - c.claimed)]].map(([l, v]) => (
                    <div key={l as string} className="kpi"><span className="xs muted">{l}</span><b>{v}</b></div>
                  ))}
                </div>
                {r.cities.length > 0 && (
                  <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>City</th><th className="num">Votes</th><th className="num">Accounts</th><th className="num">Gifts</th><th className="num">Not used yet</th></tr></thead>
                    <tbody>{r.cities.map((x) => <tr key={x.city ?? "-"}><td>{x.city ?? "—"}</td><td className="num">{x.votes}</td><td className="num">{x.accounts}</td><td className="num">{x.claims}</td><td className="num">{x.pending}</td></tr>)}</tbody></table></div>
                )}
                <span className="xs muted">“Waiting for a professional” = gifts not used yet where no professional in the student&apos;s school city offers a free service yet — that&apos;s where to recruit.</span>
              </section>

              <section className="card" style={{ gap: 10 }}>
                <span className="eyebrow">QR links (one per card run)</span>
                <ActionForm action={addGiftLink} submitLabel="Add QR link" buttonClass="btn ghost sm">
                  <input type="hidden" name="id" value={c.id} />
                  <F label="Name this card run"><input name="label" maxLength={60} placeholder="First print — December" /></F>
                </ActionForm>
                {mine.map((l) => (
                  <div key={l.id} className="card" style={{ gap: 8 }}>
                    <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}><b className="small">{l.label}</b><span className={`tag ${l.active ? "ok" : ""}`}>{l.active ? "On" : "Off"}</span></div>
                    <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
                      <div className="col" style={{ gap: 4, alignItems: "center" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrs.get(l.id)} alt={`QR code for ${l.label}`} width={120} height={120} style={{ borderRadius: 8, background: "#fff" }} />
                        <a className="link xs" href={qrs.get(l.id)} download={`parent-gift-qr-${l.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download QR</a>
                      </div>
                      <div className="col" style={{ gap: 4, minWidth: 0 }}>
                        <span className="xs" style={{ overflowWrap: "anywhere" }}>{abs(`/g/${l.code}`)}</span>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><CopyText text={abs(`/g/${l.code}`)} label="Copy link" />
                          <Link className="btn ghost sm" href={`/print/gift/${l.id}`} target="_blank" style={{ width: "auto" }}>Print the card</Link></div>
                        <span className="xs muted">{l.opens} scan{l.opens === 1 ? "" : "s"}</span>
                        <ActionForm action={saveCardsGiven} submitLabel="Save" buttonClass="btn ghost sm">
                          <input type="hidden" name="id" value={l.id} />
                          <F label="Cards handed out so far"><input name="given" type="number" min={0} defaultValue={l.cardsGiven} style={{ maxWidth: 140 }} /></F>
                        </ActionForm>
                        <form action={setGiftLinkActive}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="on" value={l.active ? "0" : "1"} /><button className="link xs" type="submit">{l.active ? "Turn this QR off" : "Turn this QR back on"}</button></form>
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            </section>
          );
        })}

        {camps.length > 0 && (
          <details className="card"><summary className="link small">+ Set up another Parent Gift campaign</summary><CreateForm /></details>
        )}
      </div>
    </>
  );
}

function CreateForm() {
  return (
    <ActionForm action={createGiftCampaign} submitLabel="Make the campaign">
      <div className="grid2">
        <F label="Name"><input name="name" maxLength={80} defaultValue="NEAREST GRANTED — Parent Gift Referral" /></F>
        <F label="How many gifts (most students who can claim one)"><input name="count" type="number" min={1} max={100000} required placeholder="200" /></F>
        <F label="Valid thru (month — blank = a year from now)"><input name="validThru" type="month" /></F>
        <F label="4-digit security code (blank = make one for me)"><input name="code" inputMode="numeric" maxLength={4} placeholder="8888" /></F>
      </div>
      <span className="xs muted">Nearest makes the 16-digit number — it&apos;s its own, never one of the distributor card numbers. The campaign starts as a draft; add a QR link, then turn it on.</span>
    </ActionForm>
  );
}
