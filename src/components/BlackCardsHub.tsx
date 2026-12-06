import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { blackCardsData, BLACK_VALUE } from "@/lib/black-cards";
import { GOLDEN_LIMITS } from "@/lib/golden";
import { db, passCampaigns } from "@/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { assignBlackCard, checkBlackStoreCode, editBlackCard, makeBlackCard, saveBlackStore, saveGoldenCardValue, setBlackCardOn, setBlackStoreMap } from "@/app/black-card-actions";

const when = (d: string | Date) => new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const day = (d: string | Date) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" });
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;
type Data = Awaited<ReturnType<typeof blackCardsData>>;
type Store = Data["stores"][number];

/** Store picker inside a card form: an Available store (stores with a card already waiting aren't listed) or type a new one. */
function StoreChooser({ stores, current, label = "Store" }: { stores: Store[]; current?: string | null; label?: string }) {
  const open = stores.filter((p) => p.active && (!p.waiting || p.id === current));
  return (
    <div className="col g8">
      <F label={label}>
        <select name="store" defaultValue={current ?? ""}>
          <option value="">{current ? "— Take it back (not at a store) —" : "— Choose an available store —"}</option>
          {open.map((p) => <option key={p.id} value={p.id}>{p.name}{p.cityName ? `, ${p.cityName}` : ""}</option>)}
        </select>
      </F>
      <details><summary className="link xs">Or type in a new store</summary>
        <div className="col g8" style={{ marginTop: 8 }}>
          <div className="grid2"><F label="Store name"><input name="ns_name" maxLength={100} /></F><F label="Street address"><input name="ns_street" maxLength={160} /></F></div>
          <div className="grid3"><F label="City"><input name="ns_city" maxLength={80} /></F><F label="ZIP"><input name="ns_zip" inputMode="numeric" maxLength={5} /></F><F label="6-digit secret number"><input name="ns_pin" inputMode="numeric" maxLength={6} autoComplete="off" /></F></div>
          <span className="xs muted">A store you type here is added to your stores and this card goes straight to it.</span>
        </div>
      </details>
    </div>
  );
}

function OnOff({ id, on, canOn }: { id: string; on: boolean; canOn: boolean }) {
  return on
    ? <form action={setBlackCardOn}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="off" /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Pause</button></form>
    : canOn ? <form action={setBlackCardOn}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="on" /><button className="btn sm" type="submit" style={{ width: "auto" }}>Activate</button></form> : null;
}

function TapLink({ link }: { link: string | null }) {
  if (!link) return null;
  return (
    <div className="col" style={{ gap: 4 }}>
      <span className="xs b">Tap link (write this on the card&apos;s chip)</span>
      <code className="xs" style={{ overflowWrap: "anywhere" }}>{link}</code>
      <div><CopyText text={link} label="Copy tap link" /></div>
    </div>
  );
}

function StoreRow({ p }: { p: Store }) {
  const st = !p.public ? "off" : p.materialsAt ? "active" : "map";
  return (
    <details className="card" style={{ gap: 8 }}>
      <summary style={{ cursor: "pointer", listStyle: "none" }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
          <span className="b">{p.name}{p.waiting ? <span className="tag ok" style={{ marginLeft: 6 }}>{p.waiting.label}</span> : null}</span>
          <span className={`tag ${st === "active" ? "ok" : st === "map" ? "warn" : ""}`}>{st === "active" ? "Active — address showing" : st === "map" ? "On the map — address hidden" : "Not on the map"}</span>
        </div>
        <span className="xs muted">{[p.street, p.cityName, p.zip].filter(Boolean).join(", ")}</span>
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
}

/**
 * The Black & Golden Cards screen (2026-12-05, updated 2026-12-06) — the same for the main owner (/admin/black-cards)
 * and the helper (/granted). A switch on top: Black Cards | Golden Cards. Both kinds work the same way: the card waits at
 * a store → a student taps it, votes, makes an account and verifies → a store employee types the store's 6-digit secret
 * number → it's on the student's account. Black Cards are then passed on; a Golden Card has one claim.
 */
export async function BlackCardsHub({ role, base, type }: { role: "owner" | "helper"; base: string; type: "black" | "gold" }) {
  const data = await blackCardsData(role);
  const { cards, golden, stores, claims } = data;
  const [camp] = await db.select().from(passCampaigns).where(and(eq(passCampaigns.kind, "gold"), sql`${passCampaigns.status} <> 'stopped'`)).orderBy(desc(passCampaigns.createdAt)).limit(1);
  const gold = type === "gold";
  const myClaims = claims.filter((c) => c.golden === gold);
  const available = stores.filter((p) => !p.waiting);
  const assigned = stores.filter((p) => p.waiting);
  const gOpen = golden.filter((g) => g.status !== "claimed");
  const gDone = golden.filter((g) => g.status === "claimed");
  const pill: React.CSSProperties = { width: "auto", borderRadius: 999, padding: "10px 18px" };
  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="row" style={{ gap: 8 }}>
        <Link href={base} className={`btn sm${gold ? " ghost" : ""}`} style={pill}>Black Cards</Link>
        <Link href={`${base}?type=gold`} className={`btn sm${gold ? "" : " ghost"}`} style={pill}>Golden Cards</Link>
      </div>

      <section className="card" style={{ gap: 6 }}>
        <p className="small" style={{ margin: 0 }}>{gold
          ? <>The 25 <b>Golden Cards</b> work exactly like the Black Cards: the card waits at a store, a student taps it, votes, makes an account and verifies, then a store employee types the store&apos;s <b>6-digit secret number</b> on the student&apos;s phone. The Golden Card&apos;s value goes on that student&apos;s account. A Golden Card has one claim (it isn&apos;t passed on) and it&apos;s one Golden Card per student.</>
          : <>Each <b>Black Card</b> waits at a store. A student taps the card, votes, makes an account and verifies, then a store employee types the store&apos;s <b>6-digit secret number</b> on the student&apos;s phone to release it. The student passes it on — the next student taps the card and the holder approves — until its claims run out. Every claim gives that student the card&apos;s value, separate from the GRANTED vouchers.</>}</p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className="btn sm" href={`/live?back=${encodeURIComponent(base)}`} style={{ width: "auto" }}>Open Nearest LIVE</Link>
          {role === "owner" && <Link className="btn ghost sm" href="/admin/gold" style={{ width: "auto" }}>Relay settings (hours to pass, days to verify)</Link>}
        </div>
        {camp?.status === "paused" && <p className="small warn" style={{ margin: 0 }}>The card relay is paused, so no card can be released or passed right now.{role === "owner" ? " Resume it in Relay settings." : " Ask Avy to resume it."}</p>}
      </section>

      {/* ───── Claims ───── */}
      <section className="card" style={{ gap: 8 }} id="claims">
        <h3 className="eyebrow" style={{ margin: 0 }}>{gold ? "Golden Card" : "Black Card"} claims — registered to a student account</h3>
        <span className="xs muted">You get an email{role === "owner" ? " and a bell" : ""} the moment a card is registered to a student account.</span>
        {myClaims.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No {gold ? "Golden" : "Black"} Card has been registered to a student account yet.</p> : (
          <div style={{ overflowX: "auto" }}><table className="table small">
            <thead><tr><th>Card</th><th>Student</th><th>How</th><th>City</th><th>When</th><th>Status</th></tr></thead>
            <tbody>{myClaims.map((c) => (
              <tr key={c.id}><td className="b">{c.label}</td><td>{c.who}</td><td>{c.via === "release" ? "Released at the store" : "Passed by a student"}</td><td>{c.city_name ?? "—"}</td><td>{when(c.at)}</td>
                <td><span className={`tag ${c.status === "holding" ? "warn" : "ok"}`}>{gold ? "Claimed" : c.status === "holding" ? "Has the card now" : c.status === "last" ? "Last claim" : "Passed it on"}</span></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      {!gold && (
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
                  <span className="xs muted">{c.moving ? `With a student${c.last_city ? ` (last in ${c.last_city})` : ""}` : c.store ? `Assigned to ${c.store}${c.store_city ? `, ${c.store_city}` : ""}` : c.last_city ? `Last claimed in ${c.last_city}` : "Not at a store yet"}</span>
                </summary>
                <TapLink link={c.tapLink} />
                {c.moving ? <p className="xs muted" style={{ margin: 0 }}>A student is holding this card, so it can&apos;t be moved to a store right now.</p> : (
                  <ActionForm action={assignBlackCard} submitLabel="Save store" buttonClass="btn sm" className="col g8">
                    <input type="hidden" name="id" value={c.id} />
                    <StoreChooser stores={stores} current={c.pass_pickup_id} label="Assign this card to a store" />
                  </ActionForm>
                )}
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><OnOff id={c.id} on={on} canOn={c.claimed < c.count} /></div>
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
              <StoreChooser stores={stores} label="Assign it to a store (optional)" />
              <span className="xs muted">Black Cards are their own inventory. They never use the GRANTED certificate vouchers or the scratch-off mix.</span>
            </ActionForm>
          </details>
        </section>
      )}

      {gold && (
        <section className="card" style={{ gap: 10 }} id="golden">
          <h3 className="eyebrow" style={{ margin: 0 }}>Golden Cards — {gDone.length} of {golden.length} claimed</h3>
          {gOpen.map((g) => {
            const r = g.relay;
            const on = !!r && !r.draft && r.status === "active";
            return (
              <details key={g.id} className="card" style={{ gap: 8 }}>
                <summary style={{ cursor: "pointer", listStyle: "none" }}>
                  <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
                    <span className="b">{g.label} <span className={`tag ${on ? "ok" : "warn"}`}>{!r || r.draft ? "Not activated" : on ? "Active" : "Paused"}</span></span>
                    <span className="xs muted">{g.value}</span>
                  </div>
                  <span className="xs muted">{r?.moving ? "A student is claiming it now" : r?.store ? `Assigned to ${r.store}${r.store_city ? `, ${r.store_city}` : ""}` : "Not at a store yet"}</span>
                </summary>
                {r && <TapLink link={r.tapLink} />}
                {r && !r.moving && (
                  <ActionForm action={assignBlackCard} submitLabel="Save store" buttonClass="btn sm" className="col g8">
                    <input type="hidden" name="id" value={r.id} />
                    <StoreChooser stores={stores} current={r.pass_pickup_id} label="Assign this card to a store" />
                  </ActionForm>
                )}
                {r && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><OnOff id={r.id} on={on} canOn={r.claimed < r.count} /></div>}
                {role === "owner" ? (
                  <ActionForm action={saveGoldenCardValue} submitLabel="Save this card's value" buttonClass="btn ghost sm" className="col g8">
                    <input type="hidden" name="id" value={g.id} />
                    <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                      <F label="It gives"><select name="perk" defaultValue={g.perk}><option value="free_services">Free services</option><option value="percent_off">Percent off every booking</option></select></F>
                      <div style={{ maxWidth: 150 }}><F label="How many free services"><input name="freeCount" type="number" min={1} max={GOLDEN_LIMITS.freeMax} defaultValue={g.freeCount} /></F></div>
                      <div style={{ maxWidth: 120 }}><F label="Percent off"><input name="percent" type="number" min={GOLDEN_LIMITS.percentMin} max={GOLDEN_LIMITS.percentMax} defaultValue={g.percentBp / 100} /></F></div>
                      <F label="How long"><select name="length" defaultValue={g.months ? "months" : "forever"}><option value="months">A number of months</option><option value="forever">Forever (percent off only)</option></select></F>
                      <div style={{ maxWidth: 110 }}><F label="Months"><input name="months" type="number" min={1} max={GOLDEN_LIMITS.monthsMax} defaultValue={g.months ?? 12} /></F></div>
                    </div>
                  </ActionForm>
                ) : <span className="xs muted">Worth: {g.value} (Avy sets this).</span>}
              </details>
            );
          })}
          <details className="card" open={gDone.length > 0}><summary className="link small">Claimed Golden Cards ({gDone.length})</summary>
            {gDone.length === 0 ? <p className="small muted" style={{ margin: 0 }}>None claimed yet.</p> : (
              <div style={{ overflowX: "auto" }}><table className="table small">
                <thead><tr><th>Card</th><th>Value</th><th>Student</th><th>City</th><th>Claimed</th><th>Value ends</th></tr></thead>
                <tbody>{gDone.map((g) => (
                  <tr key={g.id}><td className="b">{g.label}</td><td>{g.value}</td><td>{g.who ?? "—"}</td><td>{g.claimedCity ?? "—"}</td><td>{g.claimedAt ? day(g.claimedAt) : "—"}</td><td>{g.months ? (g.perkEndsAt ? day(g.perkEndsAt) : "—") : "Never"}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </details>
        </section>
      )}

      {/* ───── Stores ───── */}
      <section className="card" style={{ gap: 10 }} id="stores">
        <h3 className="eyebrow" style={{ margin: 0 }}>Stores</h3>
        <span className="xs muted">One card per store. When a card is assigned to a store, the store moves from Available to Assigned. Each store: Not on the map → <b>Show on the map</b> (name and city only) → <b>Materials dropped off</b> (the street address and directions show on Nearest LIVE).</span>
        <details className="card" open><summary className="b small" style={{ cursor: "pointer" }}>Available stores ({available.length}) — no card waiting</summary>
          <div className="col g8" style={{ marginTop: 8 }}>{available.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No available stores — add one below.</p> : available.map((p) => <StoreRow key={p.id} p={p} />)}</div>
        </details>
        <details className="card" open={assigned.length > 0}><summary className="b small" style={{ cursor: "pointer" }}>Assigned ({assigned.length}) — a card is waiting there</summary>
          <div className="col g8" style={{ marginTop: 8 }}>{assigned.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No card is waiting at a store yet.</p> : assigned.map((p) => <StoreRow key={p.id} p={p} />)}</div>
        </details>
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
