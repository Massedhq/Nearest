import "server-only";
import { randomInt } from "crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, goldenCards, nearestCardBatches, nearestCards } from "@/db";
import { newCampaignNumber } from "./campaign-numbers";
import { CARD_LIMITS, FREE_SQL } from "./nearest-cards";

/**
 * GRANTED Golden Cards (2026-12-05, owner). 25 one-of-a-kind printed gold cards, GOLD 01 … GOLD 25.
 *  - Each card has its own 16-digit number + 4-digit code (made by Nearest) and its own value, set by the main owner in
 *    Admin → Golden Cards: a number of FREE SERVICES that last a number of months, or a PERCENT OFF every booking for a
 *    number of months or forever.
 *  - 2026-12-06 (owner): a Golden Card works EXACTLY like a Black Card — it waits at a store, the student taps it, votes,
 *    makes an account and verifies, and a store employee types the store's secret number to release it (src/lib/relay.ts).
 *    It has one claim (count 1), so it's never passed on. No 16-digit number to type. The claim attaches the value to the
 *    student's account (grantGolden, called from completeIfReady). One Golden Card per student. Once claimed it moves to
 *    "Claimed" on the Black & Golden Cards page and shows on Nearest LIVE (label + city only).
 *  - The value becomes Nearest Cards on the student's account (batch purpose "golden"): free services = that many
 *    free-service cards (each one follows the normal free-card rules: the professional's chosen free service, once per
 *    professional); percent off = one percent-off card at a time (kind "percent", amount_cents = basis points), a new one
 *    appears after each booking until the time runs out. Like every Nearest Card it's honored by the professional
 *    (src/lib/promo.ts) and covers the service only — the deposit/booking fee is always paid.
 */
export const GOLDEN_TOTAL = 25;
export const GOLDEN_LIMITS = { freeMax: 24, percentMin: 5, percentMax: 50, monthsMax: 36 };
export const goldenLabel = (seq: number) => `GOLD ${String(seq).padStart(2, "0")}`;
export type Golden = typeof goldenCards.$inferSelect;

/** "3 free services · 6 months" / "20% off every booking · forever". */
export function goldenValue(g: Pick<Golden, "perk" | "freeCount" | "percentBp" | "months">) {
  const len = g.months ? `${g.months} month${g.months === 1 ? "" : "s"}` : "forever";
  return g.perk === "percent_off" ? `${g.percentBp / 100}% off every booking · ${len}` : `${g.freeCount} free service${g.freeCount === 1 ? "" : "s"} · ${len}`;
}

/** The 25 cards always exist (numbers + codes made on first open). Safe to call any time. */
export async function ensureGolden() {
  const have = new Set((await db.select({ seq: goldenCards.seq }).from(goldenCards)).map((r) => r.seq));
  for (let seq = 1; seq <= GOLDEN_TOTAL; seq++) {
    if (have.has(seq)) continue;
    let number = await newCampaignNumber();
    for (let i = 0; i < 20 && (await db.execute(sql`select 1 from golden_cards where number = ${number}`)).rows.length; i++) number = await newCampaignNumber();
    await db.insert(goldenCards).values({ seq, number, code: String(randomInt(1000, 10000)), perk: "free_services", freeCount: 1, months: 12 }).onConflictDoNothing();
  }
  // Each Golden Card's tap card: a relay card row (purpose "gold", one claim) on the hidden campaign. Made once.
  const missing = await db.select().from(goldenCards).where(sql`${goldenCards.relayBatchId} is null`);
  if (!missing.length) return;
  const { mainOwnerId } = await import("./partner");
  const owner = await mainOwnerId();
  if (!owner) return;
  const { ensureBlackCampaign } = await import("./black-cards");
  const { randomBytes } = await import("crypto");
  const camp = await ensureBlackCampaign(owner);
  for (const g of missing) {
    const [b] = await db.insert(nearestCardBatches).values({
      name: `GRANTED Golden — ${goldenLabel(g.seq)}`, kind: "free", amountCents: CARD_LIMITS.freeMax, count: 1, validThru: camp.validThru, status: "active", draft: true,
      sharedNumber: await newCampaignNumber(), sharedCode: g.code, distributorId: owner, purpose: "gold", passCampaignId: camp.id, passLabel: goldenLabel(g.seq),
      passCode: randomBytes(6).toString("hex"), createdBy: owner,
    }).returning();
    const won = await db.update(goldenCards).set({ relayBatchId: b.id }).where(and(eq(goldenCards.id, g.id), sql`${goldenCards.relayBatchId} is null`)).returning({ id: goldenCards.id });
    if (!won.length) await db.delete(nearestCardBatches).where(eq(nearestCardBatches.id, b.id)); // another request made it first
  }
}

/** The Golden Card behind a relay card row, if it is one. */
export async function goldenFor(relayBatchId: string) {
  return (await db.query.goldenCards.findFirst({ where: eq(goldenCards.relayBatchId, relayBatchId) })) ?? null;
}
/** SQL: is this nearest_card_batches row a Golden Card's tap card? */
export const IS_GOLDEN = (col: unknown) => sql`exists (select 1 from golden_cards gx where gx.relay_batch_id = ${col})`;

export async function goldenList() {
  await ensureGolden();
  const { users } = await import("@/db");
  const rows = await db.select({ g: goldenCards, first: users.firstName, last: users.lastName, email: users.email }).from(goldenCards).leftJoin(users, eq(users.id, goldenCards.claimedBy)).orderBy(asc(goldenCards.seq));
  return rows.map((r) => ({ ...r.g, first_name: r.first, last_name: r.last, email: r.email }));
}

/** Owner edits a card's value (only while it's unclaimed — a claimed card's value is already on the student's account). */
export function goldenProblem(v: { perk: string; freeCount: number; percent: number; months: number | null }) {
  if (v.perk !== "free_services" && v.perk !== "percent_off") return "Pick what the card gives.";
  if (v.perk === "free_services") {
    if (!Number.isInteger(v.freeCount) || v.freeCount < 1 || v.freeCount > GOLDEN_LIMITS.freeMax) return `Free services: 1 to ${GOLDEN_LIMITS.freeMax}.`;
    if (!v.months) return "Free services need a number of months.";
  }
  if (v.perk === "percent_off" && (!Number.isFinite(v.percent) || v.percent < GOLDEN_LIMITS.percentMin || v.percent > GOLDEN_LIMITS.percentMax)) return `Percent off: ${GOLDEN_LIMITS.percentMin}% to ${GOLDEN_LIMITS.percentMax}%.`;
  if (v.months != null && (!Number.isInteger(v.months) || v.months < 1 || v.months > GOLDEN_LIMITS.monthsMax)) return `Months: 1 to ${GOLDEN_LIMITS.monthsMax}.`;
  return null;
}

/** The city shown for a claimed Golden Card: the student's vote city, else their school's city. Never more than a city. */
export async function cityOf(userId: string) {
  const r = (await db.execute(sql`select coalesce(
      (select c.name from student_votes v join cities c on c.id = v.city_id where v.user_id = ${userId} order by v.created_at desc limit 1),
      (select c.name from student_profiles p join schools s on s.id = p.school_id join cities c on c.id = s.city_id where p.user_id = ${userId})) as city`)).rows[0] as { city: string | null } | undefined;
  return r?.city ?? null;
}

function addMonths(d: Date, m: number) { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x; }
const FOREVER = new Date(Date.UTC(2099, 11, 31, 23, 59));

/** Make the next card for a percent-off perk (one ready card at a time). */
async function makePerkCard(batchId: string, userId: string, code: string) {
  const [c] = await db.insert(nearestCards).values({ batchId, number: await newCampaignNumber(), code, status: "activated", studentId: userId, activatedAt: new Date(), shared: false }).returning();
  return c;
}

/**
 * The Golden Card was released to this student and their claim completed (completeIfReady) → attach the value to their
 * account. ONE statement claims it, so it happens once; a student who already holds a Golden Card gets nothing more.
 * city = where the card was released (the store's city) — the only place shown on Nearest LIVE.
 */
export async function grantGolden(userId: string, relayBatchId: string, city: string | null): Promise<{ id: string; label: string; value: string } | null> {
  const g = await goldenFor(relayBatchId);
  if (!g) return null;
  const now = new Date();
  const [won] = (await db.execute(sql`update golden_cards set status = 'claimed', claimed_by = ${userId}, claimed_at = now(), claimed_city = ${city}
      where id = ${g.id} and status = 'unclaimed' and not exists (select 1 from golden_cards g2 where g2.claimed_by = ${userId}) returning id`)).rows as { id: string }[];
  if (!won) return null;
  const ends = g.months ? addMonths(now, g.months) : null;
  const percent = g.perk === "percent_off";
  const [batch] = await db.insert(nearestCardBatches).values({
    name: `${goldenLabel(g.seq)} — ${goldenValue(g)}`, kind: percent ? "percent" : "free", amountCents: percent ? g.percentBp : CARD_LIMITS.freeMax,
    count: percent ? 1 : g.freeCount, claimed: percent ? 1 : g.freeCount, validThru: ends ?? FOREVER, purpose: "golden", passLabel: goldenLabel(g.seq),
  }).returning();
  const made = [];
  for (let i = 0; i < (percent ? 1 : g.freeCount); i++) made.push(await makePerkCard(batch.id, userId, g.code));
  await db.update(goldenCards).set({ perkBatchId: batch.id, perkEndsAt: ends }).where(eq(goldenCards.id, g.id));
  const { inbox } = await import("./inbox");
  await inbox(userId, { kind: "golden_ticket", title: "You have the Golden Ticket!", body: `Congratulations! Your Golden Ticket reward is on your account: ${goldenValue(g)}. Use it at checkout.`, href: "/cards", refId: `golden:${g.id}` });
  return { id: made[0].id, label: goldenLabel(g.seq), value: goldenValue(g) };
}

/** The Golden Ticket reveal (2026-12-15, owner): the student's claimed Golden Card they haven't celebrated yet, if any. */
export async function pendingReveal(userId: string): Promise<{ id: string; label: string; value: string } | null> {
  const [g] = await db.select().from(goldenCards).where(and(eq(goldenCards.claimedBy, userId), eq(goldenCards.status, "claimed"), sql`${goldenCards.revealedAt} is null`)).limit(1);
  return g ? { id: g.id, label: goldenLabel(g.seq), value: goldenValue(g) } : null;
}

/** Marks the reveal as seen so it plays only once. */
export async function markRevealed(userId: string, id: string) {
  await db.update(goldenCards).set({ revealedAt: new Date() }).where(and(eq(goldenCards.id, id), eq(goldenCards.claimedBy, userId), sql`${goldenCards.revealedAt} is null`));
}

/** Percent-off Golden perks: keep exactly one ready card while the time lasts (called before a student's cards are listed). */
export async function topUpGoldenPercent(userId: string) {
  const rows = (await db.execute(sql`select g.code, g.perk_batch_id from golden_cards g join nearest_card_batches b on b.id = g.perk_batch_id
      where g.claimed_by = ${userId} and g.perk = 'percent_off' and b.valid_thru > now()`)).rows as { code: string; perk_batch_id: string }[];
  for (const r of rows) {
    const ready = await db.select({ id: nearestCards.id }).from(nearestCards)
      .where(and(eq(nearestCards.batchId, r.perk_batch_id), eq(nearestCards.studentId, userId), eq(nearestCards.status, "activated"), sql`${nearestCards.creditId} is null`, FREE_SQL)).limit(1);
    if (ready.length) continue;
    await makePerkCard(r.perk_batch_id, userId, r.code);
    await db.update(nearestCardBatches).set({ count: sql`${nearestCardBatches.count} + 1`, claimed: sql`${nearestCardBatches.claimed} + 1` }).where(eq(nearestCardBatches.id, r.perk_batch_id));
  }
}

/** Public Golden Card activity for Nearest LIVE — label, city and date of claimed cards only. Never numbers, codes or names. */
export async function goldenPublic() {
  await ensureGolden();
  const rows = await db.select({ seq: goldenCards.seq, status: goldenCards.status, city: goldenCards.claimedCity, at: goldenCards.claimedAt }).from(goldenCards).orderBy(asc(goldenCards.seq));
  return rows.map((r) => ({ seq: r.seq, label: goldenLabel(r.seq), collected: r.status === "claimed", city: r.status === "claimed" ? r.city : null, at: r.status === "claimed" && r.at ? r.at.toISOString() : null }));
}
