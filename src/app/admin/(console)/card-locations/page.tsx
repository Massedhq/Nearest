import Link from "next/link";
import QRCode from "qrcode";
import { sql } from "drizzle-orm";
import { db, passPickups } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { PickupFields } from "@/components/PickupFields";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";
import { DFW_CITIES } from "@/db/dfw-cities";
import { lostReports } from "@/lib/lost-cards";
import { closeLostReport, replaceLostCard, savePickup, setCardPickup } from "@/app/admin/gold-actions";

export const metadata = { title: "Card locations" };
export const dynamic = "force-dynamic";

const when = (d: string) => new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
type CardRow = { id: string; label: string | null; purpose: string; status: string; draft: boolean; count: number; claimed: number; pass_code: string | null; pass_pickup_id: string | null; campaign: string | null; moving: boolean };

/**
 * CARD LOCATIONS (2026-12-04, owner: "its own lane"). Main owner only. Everything about WHERE the GRANTED Gold and
 * Platinum cards are, on one page: (1) put a card at a store, (2) the stores — each with its poster QR
 * (usenearest.com/live?store=<code>), and (3) lost-card reports from Nearest LIVE → send a new card to the store where
 * it started. One address for everything: usenearest.com/live (cards are tap only: their chip opens /live?card=<code>).
 */
export default async function CardLocations() {
  await requireMainOwner({ page: true });
  await db.execute(sql`update pass_pickups set qr_code = substr(md5(random()::text || id::text), 1, 12) where qr_code is null`);
  const stores = await db.select().from(passPickups).orderBy(passPickups.cityName, passPickups.name);
  const posters = new Map(await Promise.all(stores.filter((p) => p.qrCode).map(async (p) => [p.id, await QRCode.toDataURL(abs(`/live?store=${p.qrCode}`), { margin: 1, width: 420 })] as const)));
  const cards = (await db.execute(sql`select b.id, b.pass_label as label, b.purpose, b.status, b.draft, b.count, b.claimed, b.pass_code, b.pass_pickup_id, c.name as campaign,
      exists (select 1 from pass_holds h where h.card_id = b.id and h.status in ('linked','holding')) as moving
    from nearest_card_batches b left join pass_campaigns c on c.id = b.pass_campaign_id
    where b.purpose = 'gold' and b.status not in ('retired','stopped') order by b.purpose, b.created_at`)).rows as CardRow[];
  const lost = await lostReports();
  const openLost = lost.filter((r) => r.status === "open");
  const storeName = new Map(stores.map((p) => [p.id, `${p.name}${p.cityName ? ` · ${p.cityName}` : ""}`]));
  const waiting = (id: string) => cards.filter((k) => k.pass_pickup_id === id && !k.moving);
  const cityOpts = DFW_CITIES.map((c) => c.name).sort();
  const type = (k: CardRow) => (String(k.label ?? "").startsWith("GOLD ") ? "Golden Card" : "Black Card");
  const state = (k: CardRow) => (k.draft ? "Draft" : k.moving ? "Moving between people" : k.status === "active" ? (k.pass_pickup_id ? "Waiting at a store" : "Not at a store yet") : k.status[0].toUpperCase() + k.status.slice(1));

  return (
    <div className="col" style={{ gap: 18 }}>
      <AdminHead eyebrow="GRANTED cards" title="Card locations" />
      <datalist id="dfw-cities">{cityOpts.map((n) => <option key={n} value={n} />)}</datalist>
      <p className="p small muted" style={{ margin: 0 }}>Where every Black Card is (the 25 Golden Cards are hidden by hand and tracked on Golden Cards). One address for everyone: <b>usenearest.com/live</b>. Cards are tap only — no QR on the card.</p>
      <nav className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <a className="chip" href="#assign">1. Put a card at a store</a><a className="chip" href="#stores">2. Stores &amp; poster QR</a>
        <a className="chip" href="#lost">3. Lost cards{openLost.length ? ` (${openLost.length})` : ""}</a><Link className="chip" href="/live?back=/admin/card-locations">Open Nearest LIVE</Link>
      </nav>

      <section id="assign" className="card" style={{ gap: 12 }}>
        <h2 className="disp h3" style={{ margin: 0 }}>1. Put a card at a store</h2>
        {!stores.length ? <p className="small muted" style={{ margin: 0 }}>Add a store first (step 2).</p> : !cards.length ? <p className="small muted" style={{ margin: 0 }}>No cards yet — make them in <Link className="link" href="/admin/gold">Black Card relay</Link>.</p> : (
          <form action={setCardPickup} className="grid3" style={{ alignItems: "end" }}>
            <div className="field"><label>Card</label><select name="id" required>{cards.filter((k) => !k.moving).map((k) => <option key={k.id} value={k.id}>{k.label} ({type(k)}){k.pass_pickup_id ? ` — now at ${storeName.get(k.pass_pickup_id) ?? "a store"}` : ""}</option>)}</select></div>
            <div className="field"><label>Store</label><select name="pickup">{stores.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{storeName.get(p.id)}</option>)}<option value="">— Take it off its store —</option></select></div>
            <button className="btn" type="submit">Save</button>
          </form>
        )}
        <div className="scroll">
          <table className="tbl small">
            <thead><tr><th>Card</th><th>Claims</th><th>Where it is</th><th>Status</th><th>Tap link (write it on the card&apos;s chip)</th></tr></thead>
            <tbody>{cards.map((k) => (
              <tr key={k.id}>
                <td><b>{k.label}</b><br /><span className="xs muted">{type(k)}{k.campaign ? ` · ${k.campaign}` : ""}</span></td>
                <td>{k.claimed} of {k.count}</td>
                <td>{k.moving ? "With a student / pro" : k.pass_pickup_id ? storeName.get(k.pass_pickup_id) ?? "A store" : "—"}</td>
                <td>{state(k)}</td>
                <td>{k.pass_code ? <CopyText text={abs(`/live?card=${k.pass_code}`)} label="Copy tap link" /> : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <span className="xs muted">A card someone is holding can&apos;t be moved — it&apos;s on its way to the next person. Make, activate or stop cards in <Link className="link" href="/admin/gold">Black Card relay</Link>.</span>
      </section>

      <section id="stores" className="card" style={{ gap: 12 }}>
        <h2 className="disp h3" style={{ margin: 0 }}>2. Stores &amp; poster QR</h2>
        <p className="small muted" style={{ margin: 0 }}>Each store gets a poster QR. A student scans it at the store → votes → signs up and verifies → the employee types the store&apos;s secret number on the student&apos;s phone and hands over the card.</p>
        <details className="card" open={!stores.length}><summary className="link small">+ Add a store</summary>
          <div style={{ marginTop: 10 }}><ActionForm action={savePickup} submitLabel="Add store"><PickupFields /></ActionForm></div>
        </details>
        {stores.map((p) => {
          const here = waiting(p.id);
          return (
            <div key={p.id} className="card" style={{ gap: 8 }}>
              <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
                <b>{p.name}</b>
                <span className={`tag ${p.active ? "ok" : ""}`}>{p.active ? (here.length ? `${here.map((k) => k.label).join(", ")} waiting` : "No card waiting") : "Off"}</span>
              </div>
              <span className="small muted">{[p.street, p.cityName, p.zip].filter(Boolean).join(", ") || "No address yet"}{p.public ? " · on the map" : " · not on the map"}</span>
              {p.qrCode && posters.get(p.id) && (
                <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={posters.get(p.id)} alt={`Poster QR for ${p.name}`} width={110} height={110} style={{ borderRadius: 8, background: "#fff" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span className="xs muted" style={{ overflowWrap: "anywhere" }}>{abs(`/live?store=${p.qrCode}`)}</span>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <Link className="btn sm" href={`/print/store/${p.id}`} target="_blank" style={{ width: "auto" }}>Print the poster</Link>
                      <a className="btn ghost sm" style={{ width: "auto" }} href={posters.get(p.id)} download={`poster-qr-${p.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`}>Download QR</a>
                    </div>
                  </div>
                </div>
              )}
              <details><summary className="link xs">Edit this store or change its secret number</summary>
                <div style={{ marginTop: 8 }}><ActionForm action={savePickup} submitLabel="Save"><input type="hidden" name="id" value={p.id} /><PickupFields p={p} /></ActionForm></div>
              </details>
            </div>
          );
        })}
      </section>

      <section id="lost" className="card" style={{ gap: 12 }}>
        <h2 className="disp h3" style={{ margin: 0 }}>3. Lost cards</h2>
        <p className="small muted" style={{ margin: 0 }}>Reports people send from Nearest LIVE (&ldquo;Report this card lost&rdquo;). Send a new card to the store where it started: the lost card is retired, anyone mid-claim with it is ended, and its remaining claims move to the new card waiting at that store. Confirmed rewards are never taken back.</p>
        {!lost.length && <p className="small muted" style={{ margin: 0 }}>No reports.</p>}
        {lost.map((r) => (
          <div key={r.id} className="card" style={{ gap: 6, borderColor: r.status === "open" ? "#B3261E" : undefined }}>
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <b>{r.label} — {r.what}</b>
              <span className={`tag ${r.status === "open" ? "bad" : r.status === "replaced" ? "ok" : ""}`}>{r.status === "open" ? `Open${r.reports > 1 ? ` · ${r.reports} reports` : ""}` : r.status === "replaced" ? `Replaced by ${r.replacement ?? "a new card"}` : "Closed"}</span>
            </div>
            <span className="small">{when(r.at)}{r.lastCity ? ` · last registered in ${r.lastCity}` : ""}{r.store ? ` · started at ${r.store.name}` : ""}</span>
            {r.note && <span className="small">&ldquo;{r.note}&rdquo;</span>}
            {r.contact && <span className="xs muted">Reporter contact (private): {r.contact}</span>}
            {r.status === "open" && (
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                <ActionForm action={replaceLostCard} submitLabel={r.store ? `Send a new card to ${r.store.name}` : "Send a new card"}>
                  <input type="hidden" name="report" value={r.id} />
                  {!r.store && <div className="field"><label>Store for the new card</label><select name="pickup" required>{stores.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{storeName.get(p.id)}</option>)}</select></div>}
                </ActionForm>
                <form action={closeLostReport}><input type="hidden" name="report" value={r.id} /><ConfirmSubmit label="Found it — close" ask={`Close the report for ${r.label}? Nothing changes on the card.`} /></form>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
