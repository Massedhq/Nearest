"use server";
import { revalidatePath } from "next/cache";
import { randomBytes, randomInt } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, adminMembers, cardHelpers, goldenCards, nearestCardBatches, passPickups, passPinTries, users } from "@/db";
import { logActivity } from "@/lib/log";
import { BLACK_VALUE, STORE_PIN, cardActor, ensureBlackCampaign, freeStore } from "@/lib/black-cards";
import { newCampaignNumber } from "@/lib/campaign-numbers";
import { pinHash, PIN_TRIES } from "@/lib/relay";
import { CARD_LIMITS } from "@/lib/nearest-cards";

/**
 * Black Cards page actions (2026-12-05). Every action re-checks cardActor(): the main owner or an active Black Card
 * helper. Helper logins are made/removed by the main owner only. Everything is logged (black.*).
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const refresh = () => { revalidatePath("/admin/black-cards"); revalidatePath("/granted"); revalidatePath("/admin/gold"); revalidatePath("/admin/card-locations"); revalidatePath("/live"); };
async function actor() { const a = await cardActor(); if (!a) throw new Error("Not allowed"); return a; }
async function blackCard(id: string) {
  const b = ID.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  return b?.purpose === "gold" ? b : null;
}
async function store(id: string) {
  const p = ID.test(id) ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, id) }) : null;
  return p?.kind === "business" ? p : null;
}
const moving = async (cardId: string) => (await db.execute(sql`select 1 from pass_holds where card_id = ${cardId} and status in ('linked','holding') limit 1`)).rows.length > 0;

/** A new store typed right into a card form (fields ns_name, ns_street, ns_city, ns_zip, ns_pin). null = none typed. */
async function typedStore(form: FormData, a: { userId: string; role: string }): Promise<{ id: string; name: string; city: string } | { error: string } | null> {
  const name = s(form, "ns_name", 100);
  if (!name) return null;
  return createStore(a, { name, street: s(form, "ns_street", 160), city: s(form, "ns_city", 80), zip: s(form, "ns_zip", 10), pin: s(form, "ns_pin", 8) });
}

async function createStore(a: { userId: string; role: string }, f: { name: string; street: string; city: string; zip: string; pin: string }): Promise<{ id: string; name: string; city: string; exact: boolean } | { error: string }> {
  if (!f.name || !f.street || !f.city) return { error: "Type the store name, street address and city." };
  if (f.zip && !/^\d{5}$/.test(f.zip)) return { error: "ZIP is 5 digits." };
  if (f.pin && !STORE_PIN.test(f.pin)) return { error: "The secret number is 6 digits (or leave it blank — stores no longer need one)." };
  const { geocode } = await import("@/lib/geocode");
  const pt = await geocode(f.street, f.city, "TX", f.zip || null);
  const { mainOwnerId } = await import("@/lib/partner");
  const [p] = await db.insert(passPickups).values({ ownerId: (await mainOwnerId()) ?? a.userId, kind: "business", name: f.name, street: f.street, cityName: f.city, zip: f.zip || null,
    lat: pt?.lat ?? null, lng: pt?.lng ?? null, pinHash: "x", public: false, active: true, createdBy: a.userId }).returning();
  await db.update(passPickups).set({ pinHash: f.pin ? pinHash(p.id, f.pin) : randomBytes(16).toString("hex"), qrCode: randomBytes(6).toString("hex") }).where(eq(passPickups.id, p.id));
  await logActivity({ actorUserId: a.userId, action: "black.store_added", targetType: "pass_pickup", targetId: p.id, after: { name: f.name, city: f.city, by: a.role } });
  return { id: p.id, name: f.name, city: f.city, exact: !!pt?.exact };
}

/** The store chosen in a card form: the dropdown (an Available store) or a store typed in. */
async function chosenStore(form: FormData, a: { userId: string; role: string }, cardId?: string): Promise<{ id: string; name: string; city: string | null } | { error: string } | null> {
  const typed = await typedStore(form, a);
  if (typed) return typed;
  const sid = s(form, "store", 40);
  if (!sid) return null;
  if (!ID.test(sid)) return { error: "Choose a store." };
  const p = await freeStore(sid, cardId);
  return p ? { id: p.id, name: p.name, city: p.cityName } : { error: "That store already has a card waiting. Pick another store." };
}

/** Make a Black Card: name, how many times it can be passed (claims), and what each claim is worth. Starts paused-as-draft. */
export async function makeBlackCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const count = Number(s(form, "count", 6));
  if (!Number.isInteger(count) || count < 1 || count > 1000) return { error: "How many times can it be passed? Enter 1 to 1,000." };
  const kind = s(form, "value", 10) === "discount" ? "discount" : "free";
  const amount = kind === "discount" ? Math.round(Number(s(form, "amount", 6)) * 100) : CARD_LIMITS.freeMax;
  if (kind === "discount" && !(amount >= BLACK_VALUE.discountMin && amount <= BLACK_VALUE.discountMax)) return { error: `$ off: $${BLACK_VALUE.discountMin / 100} to $${BLACK_VALUE.discountMax / 100}.` };
  const where = await chosenStore(form, a);
  if (where && "error" in where) return { error: where.error };
  const camp = await ensureBlackCampaign(a.userId);
  const n = Number((await db.execute(sql`select count(*)::int as n from nearest_card_batches b where b.purpose = 'gold' and not exists (select 1 from golden_cards gx where gx.relay_batch_id = b.id)`)).rows[0]?.n ?? 0) + 1;
  const label = s(form, "label", 40) || `Black ${String(n).padStart(2, "0")}`;
  const number = await newCampaignNumber();
  const [b] = await db.insert(nearestCardBatches).values({
    name: `${camp.name} — ${label}`, kind, amountCents: amount, count, validThru: camp.validThru, status: "active", draft: true,
    sharedNumber: number, sharedCode: String(randomInt(100, 1000)), // Black Card = 3-digit code; Golden = 4 (2026-12-22) distributorId: a.userId, purpose: "gold", passCampaignId: camp.id, passLabel: label,
    passLaunchCity: where?.city ?? null, passPickupId: where?.id ?? null, passCode: randomBytes(6).toString("hex"), createdBy: a.userId,
  }).returning();
  await logActivity({ actorUserId: a.userId, action: "black.card_made", targetType: "card_batch", targetId: b.id, after: { label, count, kind, amount, store: where?.name ?? null, by: a.role } });
  refresh();
  return { ok: `${label} made${where ? ` and assigned to ${where.name}` : ""}. Write its tap link on the card's chip, then tap Activate.` };
}

/**
 * A Black Card made before 2026-12-22 has a 4-digit code; Black Cards now use 3 digits (Golden Cards keep 4).
 * Main owner only, and only before the card is printed into use: no claims, nobody holding it.
 */
export async function newBlackCode(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  if (a.role !== "owner") return { error: "Only Avy can change a card's code." };
  const b = await blackCard(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  if ((await db.execute(sql`select 1 from golden_cards where relay_batch_id = ${b.id} limit 1`)).rows.length) return { error: "Golden Cards keep their 4-digit code." };
  if (b.claimed > 0 || (await db.execute(sql`select 1 from pass_holds where card_id = ${b.id} limit 1`)).rows.length) return { error: "This card has already been used, so its code can't change." };
  let code = String(randomInt(100, 1000));
  for (let i = 0; i < 10 && code === b.sharedCode; i++) code = String(randomInt(100, 1000));
  await db.update(nearestCardBatches).set({ sharedCode: code }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.userId, action: "black.code_changed", targetType: "card_batch", targetId: b.id, before: { digits: b.sharedCode?.length ?? 0 }, after: { digits: 3 } });
  refresh();
  return { ok: `New 3-digit code: ${code}. Print it on the card.` };
}

/** Change how many times a card can be passed (never below what it already gave) or its name. */
export async function editBlackCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const b = await blackCard(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  const count = Number(s(form, "count", 6));
  if (!Number.isInteger(count) || count < 1 || count > 1000) return { error: "Enter 1 to 1,000." };
  if (count < b.claimed) return { error: `${b.claimed} claims were already used — it can't be lower than that.` };
  const label = s(form, "label", 40) || b.passLabel;
  await db.update(nearestCardBatches).set({ count, passLabel: label, ...(b.status === "maxed" && count > b.claimed ? { status: "active" } : {}) }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.userId, action: "black.card_edited", targetType: "card_batch", targetId: b.id, before: { count: b.count, label: b.passLabel }, after: { count, label } });
  refresh();
  return { ok: "Saved." };
}

/** Activate (live — can be released and passed) or Pause a card. */
export async function setBlackCardOn(form: FormData) {
  const a = await actor();
  const b = await blackCard(s(form, "id", 40));
  if (!b) return;
  const on = s(form, "to", 10) === "on";
  if (on && b.claimed >= b.count) return;
  await db.update(nearestCardBatches).set(on ? { draft: false, status: "active" } : { status: "paused" }).where(eq(nearestCardBatches.id, b.id));
  if (on) await ensureBlackCampaign(a.userId);
  await logActivity({ actorUserId: a.userId, action: on ? "black.card_activated" : "black.card_paused", targetType: "card_batch", targetId: b.id, before: { status: b.status, draft: b.draft }, after: { on } });
  refresh();
}

/** Put a card (Black or Golden) at a store — an Available store from the list or a new one typed in — or take it back. */
export async function assignBlackCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const b = await blackCard(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  if (await moving(b.id)) return { error: "A student has this card right now, so it can't be moved." };
  const where = await chosenStore(form, a, b.id);
  if (where && "error" in where) return { error: where.error };
  await db.update(nearestCardBatches).set({ passPickupId: where?.id ?? null, ...(where && !b.passLaunchCity ? { passLaunchCity: where.city } : {}) }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.userId, action: "black.card_assigned", targetType: "card_batch", targetId: b.id, before: { store: b.passPickupId }, after: { store: where?.id ?? null, name: where?.name ?? null } });
  refresh();
  return { ok: where ? `Assigned to ${where.name}.` : "Taken back — not at a store now." };
}

/** Add or edit a store: name and address (a secret number is optional — stores no longer release cards, 2026-12-22). */
export async function saveBlackStore(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const id = s(form, "id", 40);
  const name = s(form, "name", 100), street = s(form, "street", 160), city = s(form, "city", 80), zip = s(form, "zip", 10), pin = s(form, "pin", 8);
  if (!name || !street || !city) return { error: "Type the store name, street address and city." };
  if (zip && !/^\d{5}$/.test(zip)) return { error: "ZIP is 5 digits." };
  if (pin && !STORE_PIN.test(pin)) return { error: "The secret number is 6 digits." };
  const { geocode } = await import("@/lib/geocode");
  const pt = await geocode(street, city, "TX", zip || null);
  const values = { name, street, cityName: city, zip: zip || null, lat: pt?.lat ?? null, lng: pt?.lng ?? null };
  if (ID.test(id)) {
    const old = await store(id);
    if (!old) return { error: "Store not found." };
    await db.update(passPickups).set({ ...values, ...(pin ? { pinHash: pinHash(id, pin) } : {}) }).where(eq(passPickups.id, id));
    await logActivity({ actorUserId: a.userId, action: "black.store_edited", targetType: "pass_pickup", targetId: id, before: { name: old.name, street: old.street, city: old.cityName }, after: { ...values, pinChanged: !!pin } });
    refresh();
    return { ok: `${name} saved.` };
  }
  const made = await createStore(a, { name, street, city, zip, pin });
  if ("error" in made) return { error: made.error };
  refresh();
  return { ok: `${name} added to Available stores${made.exact ? "" : " (we couldn't find that exact address — it shows at the city center)"}. Tap "Show on the map" when it's ready.` };
}

/**
 * Where a store is on Nearest LIVE: off (not on the map) | map (on the map — name and city only) | active (materials
 * dropped off — the street address and directions show).
 */
export async function setBlackStoreMap(form: FormData) {
  const a = await actor();
  const p = await store(s(form, "id", 40));
  if (!p) return;
  const to = s(form, "to", 10);
  const set = to === "active" ? { public: true, materialsAt: p.materialsAt ?? new Date(), active: true } : to === "map" ? { public: true, materialsAt: null, active: true } : { public: false };
  await db.update(passPickups).set(set).where(eq(passPickups.id, p.id));
  await logActivity({ actorUserId: a.userId, action: "black.store_map", targetType: "pass_pickup", targetId: p.id, before: { public: p.public, materials: !!p.materialsAt }, after: { to } });
  refresh();
}

/** Check a store's secret number (e.g. when picking up a card). Wrong tries count toward the same 15-minute limit. */
export async function checkBlackStoreCode(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const p = await store(s(form, "id", 40));
  if (!p) return { error: "Choose the store." };
  const tries = (await db.execute(sql`select count(*)::int as n from pass_pin_tries where user_id = ${a.userId} and at > now() - interval '15 minutes'`)).rows[0] as { n: number };
  if (tries.n >= PIN_TRIES) return { error: "Too many wrong numbers. Try again in 15 minutes." };
  const pin = s(form, "pin", 8);
  if (pinHash(p.id, pin) !== p.pinHash) { await db.insert(passPinTries).values({ userId: a.userId }); return { error: `That isn't ${p.name}'s secret number.` }; }
  await logActivity({ actorUserId: a.userId, action: "black.store_code_checked", targetType: "pass_pickup", targetId: p.id, after: { ok: true } });
  return { ok: `Verified — that's ${p.name}'s secret number.` };
}

// ───────── Golden Card value (main owner only) ─────────

/** Set what a Golden Card gives — while it's unclaimed and nobody is in the middle of claiming it. */
export async function saveGoldenCardValue(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  if (a.role !== "owner") return { error: "Only Avy sets what a Golden Card is worth." };
  const id = s(form, "id", 40);
  const g = ID.test(id) ? await db.query.goldenCards.findFirst({ where: eq(goldenCards.id, id) }) : null;
  if (!g) return { error: "Card not found." };
  if (g.status === "claimed") return { error: "This card was already claimed — its value is on the student's account and can't change." };
  if (g.relayBatchId && (await moving(g.relayBatchId))) return { error: "A student is claiming this card right now." };
  const { goldenProblem, goldenLabel } = await import("@/lib/golden");
  const perk = s(form, "perk") === "percent_off" ? "percent_off" : "free_services";
  const forever = perk === "percent_off" && s(form, "length") === "forever";
  const v = { perk, freeCount: Number(s(form, "freeCount") || 1), percent: Number(s(form, "percent") || 0), months: forever ? null : Number(s(form, "months") || 0) || null };
  const problem = goldenProblem(v);
  if (problem) return { error: problem };
  const after = { perk, freeCount: perk === "free_services" ? v.freeCount : g.freeCount, percentBp: perk === "percent_off" ? Math.round(v.percent * 100) : g.percentBp, months: v.months };
  await db.update(goldenCards).set({ ...after, updatedBy: a.userId }).where(eq(goldenCards.id, g.id));
  await logActivity({ actorUserId: a.userId, action: "golden.value_set", targetType: "golden_card", targetId: g.id, before: { perk: g.perk, freeCount: g.freeCount, percentBp: g.percentBp, months: g.months }, after });
  refresh();
  return { ok: `${goldenLabel(g.seq)} saved.` };
}

// ───────── helper logins (main owner only) ─────────

async function ownerOnly() { const a = await actor(); if (a.role !== "owner") throw new Error("Only the main owner can do this."); return a; }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const makePassword = () => `Nearest-${randomBytes(4).toString("hex")}-${randomInt(10, 99)}`;

export async function addCardHelper(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const name = s(form, "name", 80), email = s(form, "email", 160).toLowerCase();
  let password = String(form.get("password") ?? "").trim();
  if (!name) return { error: "Enter her name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email." };
  if (password && (password.length < 10 || password.length > 128)) return { error: "Use 10 or more characters for the password, or leave it empty and one is made for you." };
  if (!password) password = makePassword();
  const taken = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (taken && taken.accountType !== "staff") return { error: "That email already has a student or professional account. Use a different email." };
  if (taken && (await db.query.adminMembers.findFirst({ where: eq(adminMembers.userId, taken.id) }))) return { error: "That email is an owner or staff login. Use a different email." };
  const { clerkClient } = await import("@clerk/nextjs/server");
  const clerk = await clerkClient();
  const [first, ...rest] = name.split(" ");
  let clerkId: string;
  try {
    const found = await clerk.users.getUserList({ emailAddress: [email] });
    if (found.data[0]) { clerkId = found.data[0].id; await clerk.users.updateUser(clerkId, { password, skipPasswordChecks: true }); }
    else clerkId = (await clerk.users.createUser({ emailAddress: [email], password, skipPasswordChecks: true, firstName: first, lastName: rest.join(" ") || undefined, unsafeMetadata: { door: "cards" } })).id;
  } catch (e) {
    console.error("card helper login", e);
    return { error: "We couldn't create the sign-in. Try a different password." };
  }
  let u = taken ?? (await db.query.users.findFirst({ where: eq(users.clerkUserId, clerkId) }));
  if (!u) [u] = await db.insert(users).values({ clerkUserId: clerkId, accountType: "staff", firstName: first, lastName: rest.join(" ") || null, email, emailVerifiedAt: new Date() }).returning();
  else await db.update(users).set({ clerkUserId: clerkId, emailVerifiedAt: u.emailVerifiedAt ?? new Date(), updatedAt: new Date() }).where(eq(users.id, u.id));
  const old = await db.query.cardHelpers.findFirst({ where: eq(cardHelpers.userId, u.id) });
  if (old) await db.update(cardHelpers).set({ status: "active", name, email }).where(eq(cardHelpers.id, old.id));
  else await db.insert(cardHelpers).values({ userId: u.id, name, email, status: "active", createdBy: a.userId });
  await logActivity({ actorUserId: a.userId, action: "black.helper_added", targetType: "card_helper", targetId: u.id, after: { name, email } });
  if (form.get("sendEmail") === "on") {
    const { sendEmail } = await import("@/lib/email");
    const url = `${process.env.APP_URL || "https://usenearest.com"}/sign-in`;
    await sendEmail({ to: email, subject: "Your Nearest Black Cards login", eyebrow: "Nearest Black Cards", heading: `Welcome, ${first}!`,
      lines: ["Your Nearest login for the Black Cards is ready.", `Email: ${email}`, `Password: ${password}`, "Sign in with the button below. You'll land on Black Cards: add stores, put cards at stores, activate cards and keep an eye on Nearest LIVE (usenearest.com/live)."],
      button: { label: "Sign in", url } }).catch(() => undefined);
  }
  refresh();
  return { ok: `Login ready. Email: ${email} · Password: ${password} — she signs in at usenearest.com/sign-in. (Shown once.)` };
}

export async function removeCardHelper(form: FormData) {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const h = await db.query.cardHelpers.findFirst({ where: eq(cardHelpers.id, id) });
  if (!h) return;
  await db.update(cardHelpers).set({ status: s(form, "to", 10) === "on" ? "active" : "removed" }).where(and(eq(cardHelpers.id, id)));
  await logActivity({ actorUserId: a.userId, action: "black.helper_status", targetType: "card_helper", targetId: h.userId, before: { status: h.status }, after: { status: s(form, "to", 10) === "on" ? "active" : "removed" } });
  refresh();
}

