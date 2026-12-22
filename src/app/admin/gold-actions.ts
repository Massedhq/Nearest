"use server";
import { revalidatePath } from "next/cache";
import { randomBytes, randomInt } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db, nearestCardBatches, passCampaigns, passPickups, passHolds } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { endOfMonth, CARD_LIMITS } from "@/lib/nearest-cards";
import { newCampaignNumber, validThruOrYear } from "@/lib/campaign-numbers";

/**
 * GRANTED GOLD (2026-12-01) — MAIN OWNER ONLY: every action re-checks requireMainOwner(), so other owners can't reach
 * it by URL or a direct request. Nothing goes live on its own: campaigns and cards start as drafts, and a card gives
 * rewards only while BOTH it and its campaign are Active. Stopped is final. Maxed out comes back only when the main
 * owner raises the limit and activates again. Every change is logged with before/after.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const refresh = () => { revalidatePath("/admin/gold", "layout"); revalidatePath("/admin/card-locations"); revalidatePath("/live"); revalidatePath("/card"); revalidatePath("/cards"); };
const int = (v: string) => (v === "" ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);

async function camp(id: string) { return ID.test(id) ? (await db.select().from(passCampaigns).where(eq(passCampaigns.id, id)).limit(1))[0] ?? null : null; }
async function card(id: string) {
  const b = ID.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  return b?.purpose === "gold" || b?.purpose === "platinum" ? b : null;
}

export async function createGoldCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const name = s(form, "name", 80) || "GRANTED Black Card";
  const totalCap = int(s(form, "totalCap", 7));
  const validThru = validThruOrYear(s(form, "validThru", 7), endOfMonth);
  if (Number.isNaN(totalCap) || (totalCap !== null && (totalCap < 1 || totalCap > 1000000))) return { error: "Total limit: a whole number, or leave it blank for no campaign total." };
  if (!validThru) return { error: "Enter Valid thru as a month (for example 2027-12)." };
  const kind = "gold"; // Platinum (professionals) was removed from the campaign (2026-12-05)
  const rules = relayRules(form);
  if ("error" in rules) return { error: rules.error };
  const [c] = await db.insert(passCampaigns).values({ kind, name, totalCap, validThru, status: "draft", createdBy: a.user.id, ...rules }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gold.campaign_created", targetType: "pass_campaign", targetId: c.id, after: { kind, name: c.name, totalCap, validThru, ...rules } });
  refresh();
  return { ok: `Black Card campaign made (draft). Add cards, then activate when you're ready.` };
}

export async function updateGoldCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const c = await camp(s(form, "id", 40));
  if (!c) return { error: "Campaign not found." };
  const totalCap = int(s(form, "totalCap", 7));
  const validThru = endOfMonth(s(form, "validThru", 7));
  if (Number.isNaN(totalCap) || (totalCap !== null && totalCap < 1)) return { error: "Total limit: a whole number, or blank for none." };
  if (totalCap !== null && totalCap < c.claimed) return { error: `${c.claimed} rewards were already given — the total can't be lower than that.` };
  if (!validThru) return { error: "Enter Valid thru as a month." };
  const name = s(form, "name", 80) || c.name;
  const rules = relayRules(form);
  if ("error" in rules) return { error: rules.error };
  await db.update(passCampaigns).set({ name, totalCap, validThru, ...rules }).where(eq(passCampaigns.id, c.id));
  await db.update(nearestCardBatches).set({ validThru }).where(eq(nearestCardBatches.passCampaignId, c.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.campaign_edited", targetType: "pass_campaign", targetId: c.id, before: { name: c.name, totalCap: c.totalCap, validThru: c.validThru, passHours: c.passHours, verifyDays: c.verifyDays, pending: c.pending }, after: { name, totalCap, validThru, ...rules } });
  refresh();
  return { ok: "Saved. (Raising a maxed-out total doesn't restart it — tap Activate.)" };
}

/** Activate / Pause / Resume / Stop a campaign. Stopped is final; maxed out activates again only with room under the total. */
export async function setGoldCampaignStatus(form: FormData) {
  const a = await requireMainOwner();
  const c = await camp(s(form, "id", 40));
  const to = s(form, "to", 10);
  if (!c || !["active", "paused", "stopped"].includes(to) || c.status === "stopped") return;
  if (to === "active" && c.totalCap != null && c.claimed >= c.totalCap) return;
  if (to === "paused" && c.status !== "active") return;
  await db.update(passCampaigns).set({ status: to }).where(eq(passCampaigns.id, c.id));
  await logActivity({ actorUserId: a.user.id, action: `gold.campaign_${to}`, targetType: "pass_campaign", targetId: c.id, before: { status: c.status }, after: { status: to } });
  refresh();
}

async function pickCode(raw: string, number: string) {
  const code = raw.replace(/\D/g, "");
  if (code && !/^\d{4}$/.test(code)) return { error: "The security code is exactly 4 digits (for example 8888 or 7777)." } as const;
  if (code) return { code } as const;
  return { code: String(randomInt(1000, 10000)) } as const;
}

/** A new physical Gold card: its own number (made here), code, QR id and claim limit. Starts as a draft. */
export async function addGoldCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const c = await camp(s(form, "campaignId", 40));
  if (!c) return { error: "Campaign not found." };
  if (c.status === "stopped") return { error: "This campaign is stopped." };
  const count = int(s(form, "count", 7));
  if (count === null || Number.isNaN(count) || count < 1 || count > 100000) return { error: "Enter how many free-service rewards this card can give." };
  const n = Number((await db.execute(sql`select count(*)::int as n from nearest_card_batches where pass_campaign_id = ${c.id}`)).rows[0]?.n ?? 0) + 1;
  if (c.kind === "platinum") return { error: "Platinum was removed from the campaign — add Black Cards to a Black Card campaign." };
  const purpose = c.kind === "platinum" ? "platinum" : "gold";
  const label = s(form, "label", 40) || `${purpose === "platinum" ? "Platinum" : "Black"} ${String(n).padStart(2, "0")}`;
  const launch = s(form, "launchCity", 80) || null;
  const number = await newCampaignNumber();
  const pc = await pickCode(s(form, "code", 6), number);
  if ("error" in pc) return { error: pc.error };
  const [b] = await db.insert(nearestCardBatches).values({
    name: `${c.name} — ${label}`, kind: "free", amountCents: CARD_LIMITS.freeMax, count, validThru: c.validThru, status: "active", draft: true,
    sharedNumber: number, sharedCode: pc.code, distributorId: a.user.id, purpose, passCampaignId: c.id, passLabel: label, passLaunchCity: launch,
    passCode: randomBytes(6).toString("hex"), createdBy: a.user.id,
  }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gold.card_created", targetType: "card_batch", targetId: b.id, after: { label, number, code: pc.code, count, campaignId: c.id } });
  refresh();
  return { ok: `${label} made (draft) — ${number.replace(/(\d{4})(?=\d)/g, "$1 ")}, code ${pc.code}.` };
}

/** Change a card's limit (never below what it already gave) or name. Raising a maxed-out card doesn't restart it. */
export async function updateGoldCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  const count = int(s(form, "count", 7));
  if (count === null || Number.isNaN(count) || count < 1) return { error: "Enter the claim limit." };
  if (count < b.claimed) return { error: `${b.claimed} rewards were already given on this card — the limit can't be lower than that.` };
  const label = s(form, "label", 40) || b.passLabel;
  await db.update(nearestCardBatches).set({ count, passLabel: label }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.card_edited", targetType: "card_batch", targetId: b.id, before: { count: b.count, label: b.passLabel }, after: { count, label } });
  refresh();
  return { ok: b.status === "maxed" && count > b.claimed ? "Saved. It stays Maxed out until you tap Activate." : "Saved." };
}

export async function changeGoldCode(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  if (!b?.sharedNumber) return { error: "Card not found." };
  const pc = await pickCode(s(form, "code", 6), b.sharedNumber);
  if ("error" in pc) return { error: pc.error };
  if (pc.code === b.sharedCode) return { error: "That's already the code." };
  await db.update(nearestCardBatches).set({ sharedCode: pc.code }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.code_changed", targetType: "card_batch", targetId: b.id, before: { code: b.sharedCode }, after: { code: pc.code } });
  refresh();
  return { ok: `Security code is now ${pc.code}.` };
}

/** Activate (draft, paused or maxed-with-room) / Pause / Stop one card. Stopped is final. */
export async function setGoldCardStatus(form: FormData) {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  const to = s(form, "to", 10);
  if (!b || !["active", "paused", "stopped"].includes(to) || b.status === "stopped" || b.status === "retired") return;
  if (to === "active" && b.claimed >= b.count) return;
  // Reactivating a card that stopped moving: only once nobody is mid-claim with it.
  if (to === "active" && b.status === "inactive" && (await db.execute(sql`select 1 from pass_holds where card_id = ${b.id} and status in ('linked','holding') limit 1`)).rows.length) return;
  if (to === "paused" && (b.draft || b.status !== "active")) return;
  await db.update(nearestCardBatches).set(to === "active" ? { status: "active", draft: false } : { status: to }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: `gold.card_${to}`, targetType: "card_batch", targetId: b.id, before: { status: b.status, draft: b.draft }, after: { status: to } });
  refresh();
}

/** Relay rules on a campaign (2026-12-03): pass window 24–72 hours, verify window 1–30 days, pending on/off. */
function relayRules(form: FormData): { passHours: number; verifyDays: number; pending: boolean } | { error: string } {
  const passHours = Number(s(form, "passHours", 3) || 48);
  const verifyDays = Number(s(form, "verifyDays", 3) || 7);
  if (!Number.isInteger(passHours) || passHours < 24 || passHours > 72) return { error: "Time to pass the card: 24 to 72 hours." };
  if (!Number.isInteger(verifyDays) || verifyDays < 1 || verifyDays > 30) return { error: "Time to finish registering: 1 to 30 days." };
  return { passHours, verifyDays, pending: form.get("pending") === "on" };
}

/** Pickups: where a card waits (a business or an owner). A secret number is optional since 2026-12-22 — students activate cards themselves. */
export async function savePickup(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const id = s(form, "id", 40);
  const name = s(form, "name", 100), kind = s(form, "kind", 10) === "owner" ? "owner" : "business";
  const street = s(form, "street", 160) || null, city = s(form, "city", 80) || null, zip = s(form, "zip", 10) || null, pin = s(form, "pin", 8);
  if (!name || !city) return { error: "Type the name and city." };
  if (pin && !/^\d{4,8}$/.test(pin)) return { error: "The secret number is 4 to 8 digits." };
  const { geocode } = await import("@/lib/geocode");
  const { pinHash } = await import("@/lib/relay");
  const pt = await geocode(street, city, "TX", zip);
  const values = { name, kind, street, cityName: city, zip, lat: pt?.lat ?? null, lng: pt?.lng ?? null, public: kind === "business" && form.get("public") === "on", active: form.get("active") !== "off" };
  if (ID.test(id)) {
    const old = await db.query.passPickups.findFirst({ where: eq(passPickups.id, id) });
    if (!old) return { error: "Pickup not found." };
    await db.update(passPickups).set({ ...values, ...(values.public && !old.materialsAt ? { materialsAt: new Date() } : {}), ...(pin ? { pinHash: pinHash(id, pin) } : {}) }).where(eq(passPickups.id, id));
    await logActivity({ actorUserId: a.user.id, action: "relay.pickup_edited", targetType: "pass_pickup", targetId: id, before: { name: old.name, city: old.cityName, public: old.public, active: old.active }, after: { name, city, public: values.public, active: values.active, pinChanged: !!pin } });
    refresh();
    return { ok: "Saved." };
  }
  const [p] = await db.insert(passPickups).values({ ownerId: a.user.id, ...values, ...(values.public ? { materialsAt: new Date() } : {}), pinHash: "x" }).returning(); // this older form's "Show on the map" = address showing
  await db.update(passPickups).set({ pinHash: pin ? pinHash(p.id, pin) : (await import("crypto")).randomBytes(16).toString("hex") }).where(eq(passPickups.id, p.id));
  await logActivity({ actorUserId: a.user.id, action: "relay.pickup_added", targetType: "pass_pickup", targetId: p.id, after: { name, kind, city, public: values.public } });
  refresh();
  return { ok: `${name} added${pt?.exact ? "" : " (address not found — shown at the city center)"}.` };
}

/** Put a card at a pickup (or take it off) — only while nobody is mid-claim with it. */
export async function setCardPickup(form: FormData) {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  const pid = s(form, "pickup", 40);
  if (!b) return;
  if ((await db.execute(sql`select 1 from pass_holds where card_id = ${b.id} and status in ('linked','holding') limit 1`)).rows.length) return;
  await db.update(nearestCardBatches).set({ passPickupId: ID.test(pid) ? pid : null }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "relay.card_pickup", targetType: "card_batch", targetId: b.id, before: { pickup: b.passPickupId }, after: { pickup: ID.test(pid) ? pid : null } });
  refresh();
}

/**
 * The relay continues on a new card: the stalled (inactive) card is RETIRED and its remaining gifts move to a new
 * card (new number, code and QR) in the city you choose. Never duplicated: the old card's limit becomes what it gave.
 */
export async function moveRemainingGifts(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  if (b.status !== "inactive") return { error: "Only an inactive card can be moved to a new card." };
  if ((await db.execute(sql`select 1 from pass_holds where card_id = ${b.id} and status in ('linked','holding') limit 1`)).rows.length) return { error: "Someone is still finishing a claim with this card." };
  const left = b.count - b.claimed;
  if (left < 1) return { error: "No gifts are left on this card." };
  const city = s(form, "launchCity", 80);
  if (!city) return { error: "Choose the city where the new card launches." };
  const pid = s(form, "pickup", 40);
  const r = await newCardFor(b, { city, pickupId: ID.test(pid) ? pid : null, label: s(form, "label", 40) }, a.user.id);
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: `${b.passLabel} retired. ${r.label} made (draft) with the ${r.left} remaining gifts, launching in ${city}. Write its tap link on the new card, then tap Activate.` };
}

type Card = typeof nearestCardBatches.$inferSelect;
/** Retire a card and move its remaining claims to a brand-new card (new number, code and tap link). Never duplicated. */
async function newCardFor(b: Card, o: { city: string; pickupId: string | null; label?: string }, actor: string): Promise<{ id: string; label: string; left: number } | { error: string }> {
  const left = b.count - b.claimed;
  const retired = await db.update(nearestCardBatches).set({ status: "retired", count: b.claimed, passPickupId: null }).where(sql`${nearestCardBatches.id} = ${b.id} and status = 'inactive' and claimed = ${b.claimed}`).returning({ id: nearestCardBatches.id });
  if (!retired.length) return { error: "The card changed — try again." };
  const n = Number((await db.execute(sql`select count(*)::int as n from nearest_card_batches where pass_campaign_id = ${b.passCampaignId}`)).rows[0]?.n ?? 0) + 1;
  const label = o.label || `${b.purpose === "platinum" ? "Platinum" : "Black"} ${String(n).padStart(2, "0")}`;
  const number = await newCampaignNumber();
  const [nb] = await db.insert(nearestCardBatches).values({
    name: `${b.name.split(" — ")[0]} — ${label}`, kind: b.kind, amountCents: b.amountCents, count: left, validThru: b.validThru, status: "active", draft: true,
    sharedNumber: number, sharedCode: String(randomInt(1000, 10000)), distributorId: actor, purpose: b.purpose, passCampaignId: b.passCampaignId, passLabel: label,
    passCode: randomBytes(6).toString("hex"), passLaunchCity: o.city, passReplaces: b.id, passPickupId: o.pickupId, createdBy: actor,
  }).returning();
  await db.update(nearestCardBatches).set({ passReplacedBy: nb.id }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: actor, action: "relay.card_replaced", targetType: "card_batch", targetId: b.id, before: { count: b.count, claimed: b.claimed, status: "inactive" }, after: { retired: true, newCard: nb.id, label, gifts: left, city: o.city, pickup: o.pickupId } });
  return { id: nb.id, label, left };
}

/**
 * Lost card (2026-12-04): a new card goes back to the store where the lost one started. Anyone mid-claim is ended
 * (endHoldsForLostCard), the old card is retired, its remaining claims move to the new card waiting at that store.
 */
export async function replaceLostCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const rid = s(form, "report", 40);
  const rep = ID.test(rid) ? (await db.execute(sql`select card_id from pass_lost_reports where id = ${rid} and status = 'open'`)).rows[0] as { card_id: string } | undefined : undefined;
  if (!rep) return { error: "That report was already handled." };
  let b = await card(rep.card_id);
  if (!b) return { error: "Card not found." };
  if (b.status === "retired" || b.status === "stopped") return { error: "That card is already retired or stopped." };
  if (b.count - b.claimed < 1) return { error: "No claims are left on this card — nothing to send out." };
  const { originalStore } = await import("@/lib/lost-cards");
  const store = await originalStore(b.id);
  const pickupId = ID.test(s(form, "pickup", 40)) ? s(form, "pickup", 40) : store?.id ?? null;
  const pk = pickupId ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, pickupId) }) : null;
  if (!pk) return { error: "Pick the store the new card goes to." };
  const { endHoldsForLostCard } = await import("@/lib/relay");
  await endHoldsForLostCard(b.id);
  await db.update(nearestCardBatches).set({ status: "inactive" }).where(eq(nearestCardBatches.id, b.id));
  b = (await card(b.id))!;
  const r = await newCardFor(b, { city: pk.cityName ?? b.passLaunchCity ?? "", pickupId: pk.id }, a.user.id);
  if ("error" in r) return { error: r.error };
  await db.execute(sql`update pass_lost_reports set status = 'replaced', replacement_card_id = ${r.id}, handled_by = ${a.user.id}, handled_at = now() where card_id = ${b.id} and status = 'open'`);
  await logActivity({ actorUserId: a.user.id, action: "relay.lost_replaced", targetType: "card_batch", targetId: b.id, after: { newCard: r.id, label: r.label, store: pk.name, claims: r.left } });
  refresh();
  return { ok: `${b.passLabel} retired. ${r.label} (${r.left} claims) is set to wait at ${pk.name}. Write its tap link on the new card and drop it off, then tap Activate.` };
}

/** The card turned up (or the report wasn't needed). */
export async function closeLostReport(form: FormData) {
  const a = await requireMainOwner();
  const rid = s(form, "report", 40);
  if (!ID.test(rid)) return;
  const r = (await db.execute(sql`update pass_lost_reports set status = 'closed', handled_by = ${a.user.id}, handled_at = now() where card_id = (select card_id from pass_lost_reports where id = ${rid}) and status = 'open' returning card_id`)).rows[0] as { card_id: string } | undefined;
  if (r) await logActivity({ actorUserId: a.user.id, action: "relay.lost_closed", targetType: "card_batch", targetId: r.card_id });
  refresh();
}

/** Exceptions: confirm a pending holder anyway (e.g. the next person had trouble registering), or expire a claim. */
export async function resolveHold(form: FormData) {
  const a = await requireMainOwner();
  const h = ID.test(s(form, "id", 40)) ? await db.query.passHolds.findFirst({ where: eq(passHolds.id, s(form, "id", 40)) }) : null;
  const to = s(form, "to", 10);
  if (!h) return;
  if (to === "confirm" && h.status === "holding") {
    await db.update(passHolds).set({ status: "confirmed", confirmedAt: new Date() }).where(eq(passHolds.id, h.id));
    if (h.rewardCardId) await db.execute(sql`update nearest_cards set status = 'activated' where id = ${h.rewardCardId} and status = 'pending'`);
    await logActivity({ actorUserId: a.user.id, action: "relay.hold_confirmed", targetType: "pass_hold", targetId: h.id, before: { status: h.status }, after: { status: "confirmed" } });
  }
  refresh();
}
