import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { blackCardsData, BLACK_VALUE } from "@/lib/black-cards";
import { db, passCampaigns } from "@/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { assignBlackCard, checkBlackStoreCode, editBlackCard, makeBlackCard, saveBlackStore, setBlackCardOn, setBlackStoreMap } from "@/app/black-card-actions";

const when = (d: string | Date) => new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;

/**
 * The Black Cards screen (2026-12-05) — the same for the main owner (/admin/black-cards) and the Black Card helper
 * (/card-team). Everything for the Black Cards in one place, top to bottom: card claims, cards, stores, check a code.
 */
export async function BlackCardsHub({ role, liveBack }: { role: "owner" | "helper"; liveBack: string }) {
  const { cards, stores, claims } = await blackCardsData(role);
  const [camp] = await db.select().from(passCampaigns).where(and(eq(passCampaigns.kind, "gold"), sql`${passCampaigns.status} <> 'stopped'`)).orderBy(desc(passCampaigns.createdAt)).limit(1);
  const storeOpts = stores.filter((p) => p.active);
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="card" style={{ gap: 6 }}>
        <p className="small" style={{ margin: 0 }}>Each Black Card waits at a store. A student taps the card, votes, makes an account and verifies, then a store employee types the store&apos;s <b>6-digit secret number</b> on the student&apos;s phone to release it. The student passes it on — the next student taps the card and the holder approves — until the card&apos;s claims run out. Every claim gives that student the card&apos;s value, separate from the GRANTED vouchers.</p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className="btn sm" href={`/live?back=${encodeURIComponent(liveBack)}`} style={{ width: "auto" }}>Open Nearest LIVE</Link>
          {role === "owner" && <Link className="btn ghost sm" href="/admin/gold" style={{ width: "auto" }}>Relay settings (hours to pass, days to verify)</Link>}
        </div>
        {camp?.status === "paused" && <p className="small warn" style={{ margin: 0 }}>The Black Card relay is paused, so no card can be released or passed right now.{role === "owner" ? " Resume it in Relay settings." : " Ask Avy to resume it."}</p>}
      </section>

      {/* ───── Claims ───── */}
      <section className="card" style={{ gap: 8 }} id="claims">
        <h3 className="eyebrow" style={{ margin: 0 }}>Card claims — registered to a student account</h3>
        <span className="xs muted">You get an email{role === "owner" ? " and a bell" : ""} the moment a Black Card is registered to a student account.</span>
        {claims.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No Black Card has been registered to a student account yet.</p> : (
          <div style={{ overflowX: "auto" }}><table className="table small">
            <thead><tr><th>Card</th><th>Student</th><th>How</th><th>City</th><th>When</th><th>Status</th></tr></thead>
            <tbody>{claims.map((c) => (
              <tr key={c.id}><td className="b">{c.label}</td><td>{c.who}</td><td>{c.via === "release" ? "Released at the store" : "Passed by a student"}</td><td>{c.city_name ?? "—"}</td><td>{when(c.at)}</td>
                <td><span className={`tag ${c.status === "holding" ? "warn" : "ok"}`}>{c.status === "holding" ? "Has the card now" : c.status === "last" ? "Last claim" : "Passed it on"}</span></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      {/* ───── Cards ───── */}
      <section className="card" style={{ gap: 10 }} id="cards">
        <h3 className="eyebrow" style={{ margin: 0 }}>Black Cards ({cards.length})</h3>
        {cards.length === 0 && <p className="small muted" style={{ margin: 0 }}>No Black Cards yet — make the first one below.</p>}
        {cards.map((c) => {
          const left = Math.max(0, c.count - c.claimed);
          const on = !c.draft && c.status === "active";
          return (
            <details key={c.id} className="card" style={{ gap: 8 }}>
              <summary style={{ cursor: "pointer", listStyle: "none" }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
                  <span className="b">{c.label} <span className={`tag ${on ? "ok" : c.status === "maxed" ? "bad" : "warn"}`}>{c.draft ? "Not activated" : c.status === "maxed" ? "All claims used" : c.status === "inactive" ? "Stopped moving" : on ? "Active" : "Paused"}</span></span>
                  <span className="xs muted">{c.value} · {c.claimed} of {c.count} claims · {left} left</span>
                </div>
                <span className="xs muted">{c.moving ? `With a student${c.last_city ? ` (last in ${c.last_city})` : ""}` : c.store ? `Waiting at ${c.store}${c.store_city ? `, ${c.store_city}` : ""}` : c.last_city ? `Last claimed in ${c.last_city}` : "Not at a store yet"}</span>
              </summary>
              {c.tapLink && (
                <div className="col" style={{ gap: 4 }}>
                  <span className="xs b">Tap link (write this on the card&apos;s chip)</span>
                  <code className="xs" style={{ overflowWrap: "anywhere" }}>{c.tapLink}</code>
                  <div><CopyText text={c.tapLink} label="Copy tap link" /></div>
                </div>
              )}
              {c.moving ? <p className="xs muted" style={{ margin: 0 }}>A student is holding this card, so it can&apos;t be moved to a store right now.</p> : (
                <form action={assignBlackCard} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <input type="hidden" name="id" value={c.id} />
                  <F label="Put this card at a store"><select name="store" defaultValue={c.pass_pickup_id ?? ""}><option value="">— Not at a store —</option>{storeOpts.map((p) => <option key={p.id} value={p.id}>{p.name}{p.cityName ? `, ${p.cityName}` : ""}</option>)}</select></F>
                  <button className="btn sm" type="submit" style={{ width: "auto" }}>Save</button>
                </form>
              )}
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {!on && c.claimed < c.count && <form action={setBlackCardOn}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="on" /><button className="btn sm" type="submit" style={{ width: "auto" }}>Activate</button></form>}
                {on && <form action={setBlackCardOn}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value="off" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Pause</button></form>}
              </div>
              <ActionForm action={editBlackCard} submitLabel="Save changes" buttonClass="btn ghost sm" className="col g8">
                <input type="hidden" name="id" value={c.id} />
                <div className="grid2">
                  <F label="Card name"><input name="label" defaultValue={c.label} maxLength={40} /></F>
                  <F label={`How many times it can be passed (at least ${c.claimed})`}><input name="count" type="number" min={Math.max(1, c.claimed)} max={1000} defaultValue={c.count} /></F>
                </div>
              </ActionForm>
            </details>
          );
        })}
        <details className="card" open={cards.length === 0}><summary className="link small">+ Make a Black Card</summary>
          <ActionForm action={makeBlackCard} submitLabel="Make the card">
            <div className="grid2">
              <F label="Card name (blank = Black 01, 02…)"><input name="label" maxLength={40} /></F>
              <F label="How many times it can be passed"><input name="count" type="number" min={1} max={1000} defaultValue={10} required /></F>
            </div>
            <div className="grid2">
              <F label="Each claim is worth"><select name="value" defaultValue="free"><option value="free">One free service</option><option value="discount">$ off a service</option></select></F>
              <F label={`$ off (only for "$ off": ${BLACK_VALUE.discountMin / 100}–${BLACK_VALUE.discountMax / 100})`}><input name="amount" type="number" min={BLACK_VALUE.discountMin / 100} max={BLACK_VALUE.discountMax / 100} placeholder="20" /></F>
            </div>
            <F label="Starting city (optional — filled from the store when you put it there)"><input name="city" maxLength={80} /></F>
            <span className="xs muted">Black Cards are their own inventory. They never use the GRANTED certificate vouchers or the scratch-off mix.</span>
          </ActionForm>
        </details>
      </section>

      {/* ───── Stores ───── */}
      <section className="card" style={{ gap: 10 }} id="stores">
        <h3 className="eyebrow" style={{ margin: 0 }}>Stores ({stores.length})</h3>
        <span className="xs muted">Not on the map → <b>Show on the map</b> (name and city only) → <b>Materials dropped off</b> (the street address and directions show on Nearest LIVE).</span>
        {stores.map((p) => {
          const st = !p.public ? "off" : p.materialsAt ? "active" : "map";
          const here = cards.filter((c) => c.pass_pickup_id === p.id && !c.moving);
          return (
            <details key={p.id} className="card" style={{ gap: 8 }}>
              <summary style={{ cursor: "pointer", listStyle: "none" }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
                  <span className="b">{p.name}</span>
                  <span className={`tag ${st === "active" ? "ok" : st === "map" ? "warn" : ""}`}>{st === "active" ? "Active — address showing" : st === "map" ? "On the map — address hidden" : "Not on the map"}</span>
                </div>
                <span className="xs muted">{[p.street, p.cityName, p.zip].filter(Boolean).join(", ")}{here.length ? ` · Card waiting: ${here.map((c) => c.label).join(", ")}` : " · No card waiting"}</span>
              </summary>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {st !== "map" && <form action={setBlackStoreMap}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="map" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>{st === "off" ? "Show on the map" : "Hide the address"}</button></form>}
                {st !== "active" && <form action={setBlackStoreMap}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="active" /><button className="btn sm" type="submit" style={{ width: "auto" }}>Materials dropped off — make it Active</button></form>}
                {st !== "off" && <form action={setBlackStoreMap}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="off" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Take off the map</button></form>}
              </div>
              <ActionForm action={saveBlackStore} submitLabel="Save store" buttonClass="btn ghost sm" className="col g8">
                <input type="hidden" name="id" value={p.id} />
                <div className="grid2"><F label="Store name"><input name="name" defaultValue={p.name} maxLength={100} required /></F><F label="Street address"><input name="street" defaultValue={p.street ?? ""} maxLength={160} required /></F></div>
                <div className="grid3"><F label="City"><input name="city" defaultValue={p.cityName ?? ""} maxLength={80} required /></F><F label="ZIP"><input name="zip" defaultValue={p.zip ?? ""} inputMode="numeric" maxLength={5} /></F><F label="New 6-digit secret number (blank = keep)"><input name="pin" inputMode="numeric" maxLength={6} autoComplete="off" /></F></div>
              </ActionForm>
            </details>
          );
        })}
        <details className="card" open={stores.length === 0}><summary className="link small">+ Add a store</summary>
          <ActionForm action={saveBlackStore} submitLabel="Add the store">
            <div className="grid2"><F label="Store name"><input name="name" maxLength={100} required /></F><F label="Street address"><input name="street" maxLength={160} required /></F></div>
            <div className="grid3"><F label="City"><input name="city" maxLength={80} required /></F><F label="ZIP"><input name="zip" inputMode="numeric" maxLength={5} /></F><F label="6-digit secret number"><input name="pin" inputMode="numeric" maxLength={6} pattern="\d{6}" required autoComplete="off" /></F></div>
            <span className="xs muted">Give the secret number only to the store&apos;s employees — they type it on the student&apos;s phone to release the card. It&apos;s never shown again here, so write it down.</span>
          </ActionForm>
        </details>
      </section>

      {/* ───── Check a code ───── */}
      <section className="card" style={{ gap: 8 }} id="check">
        <h3 className="eyebrow" style={{ margin: 0 }}>Check a store&apos;s secret number</h3>
        <span className="xs muted">Use this when you pick up a card from a store, to make sure the number they have is right.</span>
        <ActionForm action={checkBlackStoreCode} submitLabel="Check" className="col g8">
          <div className="grid2">
            <F label="Store"><select name="id" required defaultValue=""><option value="" disabled>Choose…</option>{stores.map((p) => <option key={p.id} value={p.id}>{p.name}{p.cityName ? `, ${p.cityName}` : ""}</option>)}</select></F>
            <F label="Secret number"><input name="pin" inputMode="numeric" maxLength={8} autoComplete="off" required /></F>
          </div>
        </ActionForm>
      </section>
    </div>
  );
}
