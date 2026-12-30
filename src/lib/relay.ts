import "server-only";
import { createHash, randomInt } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, users, studentProfiles, professionalProfiles, nearestCardBatches, passCampaigns, passPickups, passHolds, passPinTries, cities } from "@/db";
import { passState, PASS_STATE_LABEL, type PassState } from "./pass-cards";

/**
 * GRANTED GOLD (students) + PLATINUM (professionals) RELAY (2026-12-03, owner).
 *
 * 1. A card waits at a pickup (a business, or an owner). The student scans the STORE's QR (/pk/<code>) → vote → account
 *    → student verification (school email code, or school ID + live selfie — pending counts) → "Ready for Card" (the release screen never names the card)
 *    with that store and card already filled in → the employee types the store's secret number to release it. Professionals: "Ready for a Platinum Card" once
 *    their account exists; the release reserves their guaranteed spot so they can finish setup in a closed category.
 * 2. The claim completes when the person is fully registered and verified (students: verified; pros: every setup
 *    step done + ID verified by Nearest). That uses one gift on the card. Students get a free-service voucher that
 *    stays PENDING (campaign.pending) until the card moves on; pros get their guaranteed spot (never past 10).
 * 3. The holder taps "Pass the card" (top of their account). The next person scans the QR on the card (or taps it),
 *    votes, signs up, verifies, then shares their location (required — the journey stop) → the holder taps Approve
 *    (a printed QR can be photographed, so a scan alone is never proof). Backup: the 6-digit code shown to the holder;
 *    typing it counts as the approval. Within pass_hours (24–72) the card must move; within verify_days the next
 *    person must finish. When they do: the holder's reward is CONFIRMED and the next person becomes the holder.
 * 4. The person who takes the LAST gift is confirmed right away (nothing left to pass).
 * 5. Missed deadline → that person's pending reward/guarantee expires (gift goes back to the card), the card goes
 *    INACTIVE, the owner is told and decides: put it back at a pickup, or move the remaining gifts to a new card.
 *    Confirmed rewards are never taken back.
 * Public map: cities only — never a name, school, address or exact location of a person.
 */

export type Audience = "student" | "pro";
export const AUDIENCE_OF: Record<string, Audience> = { gold: "student", platinum: "pro" };
export const CARD_NAME: Record<Audience, string> = { student: "Black Card", pro: "Platinum Card" };
/** Platinum (professionals) was removed from the campaign (2026-12-05, owner). Its code stays dormant: no new Platinum
 *  campaigns, no pro relay box, no guaranteed spot, and Platinum cards are left off Nearest LIVE. */
export const PLATINUM_ENABLED = false;
/** The relay card is now the "Black Card" (2026-12-05). Older cards were labelled "Gold 01" — shown as "Black 01". */
/** What one claim on this Black Card is worth, in words (owner sets it per card: one free service or $ off). */
export const rewardWord = (c: { kind: string; amountCents: number }) => (c.kind === "free" ? "free-service voucher" : `$${Math.round(c.amountCents / 100)}-off voucher`);
export const relayLabel = (l: string | null | undefined) => (l ?? "Black Card").replace(/^Gold\b/, "Black"); // "GOLD 07" (Golden Cards) stays
export const PURPOSE: Record<Audience, string> = { student: "gold", pro: "platinum" };
export const PIN_TRIES = 5; // wrong secret numbers per 15 minutes per account
export const HOLD_LABEL: Record<string, string> = { linked: "Finishing registration", holding: "Has the card — pass it on", confirmed: "Passed on — confirmed", last: "Took the last gift — confirmed", expired: "Expired" };

export const pinHash = (pickupId: string, pin: string) => createHash("sha256").update(`${pickupId}:${pin.trim()}`).digest("hex");
const APP = () => process.env.APP_URL || "https://usenearest.com";

// ───────────────────────── who is ready ─────────────────────────

/**
 * Students: verified as a student. Pending counts (owner, 2026-12-03): they confirmed the school email assigned to them,
 * or sent their school ID with a LIVE selfie (or proof of enrollment). Parent approval is for booking, not for the card.
 */
export async function studentReady(userId: string): Promise<{ ready: boolean; missing?: string; href?: string; city?: string | null }> {
  const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) });
  if (!p) return { ready: false, missing: "Create your student account first.", href: "/sign-up" };
  const { verifyStep } = await import("./student");
  const sent = p.verificationStatus === "verified" || p.verificationStatus === "pending" || p.verificationStatus === "manual_review";
  if (!sent) return { ready: false, missing: "Verify you're a student.", href: (await verifyStep(userId, p)) ?? "/verify" };
  return { ready: true, city: null };
}

/** Professionals: every setup step done and the ID checked by Nearest. */
export async function proReady(userId: string): Promise<{ ready: boolean; missing?: string; href?: string; city?: string | null }> {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  if (!p) return { ready: false, missing: "Create your professional account first.", href: "/pro/sign-up" };
  const { setupSteps, setupComplete } = await import("./pro");
  const steps = await setupSteps(userId);
  if (!setupComplete(steps)) { const next = steps.find((s) => !s.done && !s.optional); return { ready: false, missing: `Finish your profile: ${next?.label ?? "setup"}.`, href: next?.href ?? "/pro/home" }; }
  if (p.identityStatus !== "verified") return { ready: false, missing: "Nearest still needs to verify your ID.", href: "/pro/setup/identity" };
  const cityId = p.cityId ?? p.slotCityId;
  const city = cityId ? (await db.query.cities.findFirst({ where: eq(cities.id, cityId) }))?.name ?? null : null;
  return { ready: true, city };
}

export const readyFor = (userId: string, a: Audience) => (a === "student" ? studentReady(userId) : proReady(userId));

/** Does this professional hold (or is finishing) a Platinum Card? → their guaranteed spot (never past 10). */
export async function hasPlatinum(userId: string) {
  if (!PLATINUM_ENABLED) return false;
  return (await db.execute(sql`select 1 from pass_holds where user_id = ${userId} and audience = 'pro' and status in ('linked','holding','confirmed','last') limit 1`)).rows.length > 0;
}

// ───────────────────────── cards, holds ─────────────────────────

type Card = typeof nearestCardBatches.$inferSelect;
type Hold = typeof passHolds.$inferSelect;

async function cardAndCamp(cardId: string) {
  const card = await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, cardId) });
  const camp = card?.passCampaignId ? await db.query.passCampaigns.findFirst({ where: eq(passCampaigns.id, card.passCampaignId) }) : null;
  return { card, camp };
}

/** The card's open holds (someone finishing registration and/or someone holding it). */
async function openHolds(cardId: string) {
  return db.select().from(passHolds).where(and(eq(passHolds.cardId, cardId), sql`${passHolds.status} in ('linked','holding')`)).orderBy(passHolds.seq);
}

async function nextSeq(cardId: string) {
  const [r] = (await db.execute(sql`select coalesce(max(seq), 0) + 1 as n from pass_holds where card_id = ${cardId}`)).rows as { n: number }[];
  return Number(r?.n ?? 1);
}

async function nameOf(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { firstName: true, email: true } });
  return { first: u?.firstName?.trim() || "there", email: u?.email ?? null };
}

/** The card's owner (the campaign creator / main owner) gets a bell + email. */
async function tellOwner(title: string, body: string) {
  const { mainOwnerId } = await import("./partner");
  const owner = await mainOwnerId();
  if (!owner) return;
  const { notifyAdmins } = await import("./outreach");
  await notifyAdmins({ kind: "relay", title, body, href: "/admin/black-cards" }, [owner]).catch(() => undefined);
  const o = await db.query.users.findFirst({ where: eq(users.id, owner), columns: { email: true } });
  const { sendEmail } = await import("./email");
  await sendEmail({ to: o?.email, subject: title, eyebrow: "GRANTED relay", heading: title, lines: body.split("\n"), button: { label: "Open Black Cards", url: `${APP()}/admin/black-cards` } }).catch(() => undefined);
}

async function tellPerson(userId: string, a: Audience, title: string, body: string) {
  const href = a === "student" ? "/cards" : "/pro/home";
  const { inbox } = await import("./inbox");
  await inbox(userId, { kind: "relay", title, body, href });
  const n = await nameOf(userId);
  const { sendEmail } = await import("./email");
  await sendEmail({ to: n.email, subject: title, eyebrow: CARD_NAME[a], heading: title, lines: [`Hi ${n.first},`, ...body.split("\n")], button: { label: "Open Nearest", url: `${APP()}${href}` } }).catch(() => undefined);
}

/** Take one gift off the card (and the campaign total) in ONE statement; flips to maxed on the last one. */
async function takeGift(card: Card) {
  const r = await db.execute(sql`with camp as (
      select id from pass_campaigns where id = ${card.passCampaignId} and status = 'active' and valid_thru >= now()
        and (total_cap is null or claimed < total_cap) for update),
    slot as (
      update nearest_card_batches set claimed = claimed + 1, status = case when claimed + 1 >= count then 'maxed' else status end
      where id = ${card.id} and purpose in ('gold','platinum') and status = 'active' and not draft and valid_thru >= now() and claimed < count
        and exists (select 1 from camp) returning claimed, count),
    total as (
      update pass_campaigns set claimed = claimed + 1, status = case when total_cap is not null and claimed + 1 >= total_cap then 'maxed' else status end
      where id in (select id from camp) and exists (select 1 from slot) returning claimed, total_cap)
    select s.claimed, s.count, t.claimed as camp_claimed, t.total_cap from slot s, total t`);
  const row = r.rows[0] as { claimed: number; count: number; camp_claimed: number; total_cap: number | null } | undefined;
  if (!row) return null;
  return { last: row.claimed >= row.count || (row.total_cap != null && row.camp_claimed >= row.total_cap) };
}

async function giveGiftBack(card: Card) {
  await db.execute(sql`update nearest_card_batches set claimed = greatest(claimed - 1, 0), status = case when status = 'maxed' then 'active' else status end where id = ${card.id}`);
  await db.execute(sql`update pass_campaigns set claimed = greatest(claimed - 1, 0), status = case when status = 'maxed' then 'active' else status end where id = ${card.passCampaignId}`);
}

/**
 * A linked person finished registration + verification → their claim completes: one gift taken, their reward
 * (student: free-service voucher, pending unless last; pro: guaranteed spot), and the previous holder CONFIRMED.
 * Safe to call any time; does nothing until they're ready.
 */
export async function completeIfReady(h: Hold): Promise<{ done: boolean; last?: boolean; error?: string }> {
  if (h.status !== "linked") return { done: false };
  const a = h.audience as Audience;
  if (h.via === "pass" && !h.approvedAt) return { done: false }; // waiting for the holder's Approve
  const ready = await readyFor(h.userId, a);
  if (!ready.ready) return { done: false };
  const { card, camp } = await cardAndCamp(h.cardId);
  if (!card || !camp) return { done: false, error: "Card not found." };
  // Claim the hold first (only one completion ever), then the gift.
  const claimed = await db.update(passHolds).set({ status: "holding", readyAt: new Date() }).where(and(eq(passHolds.id, h.id), eq(passHolds.status, "linked"))).returning({ id: passHolds.id });
  if (!claimed.length) return { done: false };
  const took = await takeGift(card);
  if (!took) {
    await db.update(passHolds).set({ status: "expired", expiredAt: new Date(), expireReason: "No gifts left on the card" }).where(eq(passHolds.id, h.id));
    return { done: false, error: "This card has no gifts left." };
  }
  let rewardCardId: string | null = null;
  const { goldenFor, grantGolden } = await import("./golden");
  const golden = a === "student" ? await goldenFor(card.id) : null;
  if (golden) {
    // Golden Card (one claim, never passed): its owner-set value goes on the student's account.
    const g = await grantGolden(h.userId, card.id, h.cityName);
    rewardCardId = g?.id ?? null;
  } else if (a === "student") {
    const status = took.last || !camp.pending ? "activated" : "pending";
    const r = await db.execute(sql`insert into nearest_cards (batch_id, number, code, status, student_id, activated_at, shared, source_text, source_match)
      values (${card.id}, ${card.sharedNumber}, ${card.sharedCode}, ${status}, ${h.userId}, now(), true, ${`Black Card relay — ${relayLabel(card.passLabel)}`}, 'none')
      on conflict do nothing returning id`);
    rewardCardId = (r.rows[0] as { id: string } | undefined)?.id ?? null;
  }
  const deadline = new Date(Date.now() + camp.passHours * 3600_000);
  await db.update(passHolds).set(took.last
    ? { status: "last", confirmedAt: new Date(), rewardCardId }
    : { status: "holding", deadlineAt: deadline, rewardCardId }).where(eq(passHolds.id, h.id));
  // The person who passed it to them: confirmed.
  if (h.prevHoldId) {
    const prev = await db.query.passHolds.findFirst({ where: eq(passHolds.id, h.prevHoldId) });
    if (prev && prev.status === "holding") {
      await db.update(passHolds).set({ status: "confirmed", confirmedAt: new Date() }).where(eq(passHolds.id, prev.id));
      if (prev.rewardCardId) await db.execute(sql`update nearest_cards set status = 'activated' where id = ${prev.rewardCardId} and status = 'pending'`);
      await tellPerson(prev.userId, a, a === "student" ? "Your Black Card reward is confirmed" : "Your guaranteed spot is confirmed",
        a === "student" ? `The person you passed the GRANTED Black Card to finished registering. Your ${rewardWord(card)} is confirmed — choose it at checkout.` : "The professional you passed the Platinum Card to finished registering. Your guaranteed spot is secured.");
    }
  }
  if (a === "student") await (await import("./black-cards")).notifyClaim(card.id, h.cityName, took.last).catch(() => undefined);
  if (golden) {
    const { goldenValue } = await import("./golden");
    await tellPerson(h.userId, a, `You claimed ${relayLabel(card.passLabel)}!`, `Your GRANTED Golden Card is on your account: ${goldenValue(golden)}. Choose it at checkout when you book — it's in Cards & activations.`);
    return { done: true, last: true };
  }
  await tellPerson(h.userId, a, took.last ? `You took the last gift on ${relayLabel(card.passLabel)}` : `You have the ${CARD_NAME[a]}`,
    took.last
      ? (a === "student" ? `You took the last gift on this card, so there's nothing to pass on. Your ${rewardWord(card)} is confirmed.` : "You took the last spot on this card, so there's nothing to pass on. Your guaranteed spot is secured.")
      : `Tap "Pass the card" at the top of your account within ${camp.passHours} hours, then have the next ${a === "student" ? "student" : "professional"} scan the card. ${a === "student" ? `Your ${rewardWord(card)}` : "Your guaranteed spot"} is secured once they finish registering.`);
  return { done: true, last: took.last };
}

// ───────────────────────── release at a pickup ─────────────────────────

/** Pickups that have a card waiting for this audience (shown on the person's account for the employee to pick). */
export async function waitingPickups(a: Audience) {
  return (await db.execute(sql`select p.id, p.name, p.kind, p.city_name as city, b.id as card_id, b.pass_label as label
    from pass_pickups p join nearest_card_batches b on b.pass_pickup_id = p.id
    join pass_campaigns c on c.id = b.pass_campaign_id
    where p.active and b.purpose = ${PURPOSE[a]} and b.status = 'active' and not b.draft and c.status = 'active' and b.claimed < b.count
      and not exists (select 1 from pass_holds h where h.card_id = b.id and h.status in ('linked','holding'))
    order by p.city_name, p.name`)).rows as { id: string; name: string; kind: string; city: string | null; card_id: string; label: string | null }[];
}

/** The employee picks the pickup on the person's phone and types its secret number. */
export async function releaseCard(userId: string, a: Audience, pickupId: string, pin: string): Promise<{ ok: string } | { error: string }> {
  const tries = (await db.execute(sql`select count(*)::int as n from pass_pin_tries where user_id = ${userId} and at > now() - interval '15 minutes'`)).rows[0] as { n: number };
  if (tries.n >= PIN_TRIES) return { error: "Too many wrong secret numbers. Try again in 15 minutes." };
  const pickup = /^[0-9a-f-]{36}$/.test(pickupId) ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, pickupId) }) : null;
  if (!pickup || !pickup.active) return { error: "Choose where the card is being handed out." };
  if (!/^\d{4,8}$/.test(pin.trim()) || pinHash(pickup.id, pin) !== pickup.pinHash) {
    await db.insert(passPinTries).values({ userId });
    return { error: "That secret number isn't right." };
  }
  if (a === "student") { const r = await studentReady(userId); if (!r.ready) return { error: `Not ready yet: ${r.missing}` }; }
  const { currentPass } = await import("./pass-cards");
  const tapped = (await currentPass())?.card.id;
  const waiting = (await db.select().from(nearestCardBatches).where(and(eq(nearestCardBatches.passPickupId, pickup.id), eq(nearestCardBatches.purpose, PURPOSE[a])))).filter((c) => c.status === "active" && !c.draft && c.claimed < c.count);
  const card = waiting.find((c) => c.id === tapped) ?? waiting[0];
  if (!card) return { error: `There's no card waiting at ${pickup.name}.` };
  const own = await alreadyHas(userId, a, card.id);
  if (own) return { error: own };
  if ((await openHolds(card.id)).length) return { error: "That card has already been handed out." };
  const camp = card.passCampaignId ? await db.query.passCampaigns.findFirst({ where: eq(passCampaigns.id, card.passCampaignId) }) : null;
  if (!camp || passState(card, camp) !== "active") return { error: "That card isn't active right now." };
  if (a === "pro") { const full = await platinumFullFor(userId); if (full) return { error: full }; }
  const [h] = await db.insert(passHolds).values({ cardId: card.id, campaignId: camp.id, seq: await nextSeq(card.id), userId, audience: a, via: "release", pickupId: pickup.id, cityName: pickup.cityName,
    lat: pickup.lat, lng: pickup.lng, locationSource: "pickup", status: "linked" }).onConflictDoNothing().returning();
  if (!h) return { error: "This card was just handed out." };
  await db.update(nearestCardBatches).set({ passPickupId: null }).where(eq(nearestCardBatches.id, card.id));
  const { logActivity } = await import("./log");
  await logActivity({ actorUserId: userId, action: "relay.released", targetType: "pass_card", targetId: card.id, after: { pickup: pickup.name, audience: a } });
  const done = await completeIfReady(h);
  return { ok: done.done ? `Released. You have ${card.passLabel ?? `the ${CARD_NAME[a]}`}.` : `Released. Finish your registration and verification to complete your claim.` };
}

/**
 * "Activate my card" (2026-12-22, owner — replaces the store employee's secret number): the card this phone tapped or
 * typed in, nobody holding it yet, and the student verified → their claim starts (same as a release; Golden → the
 * Golden Ticket reveal, Black → pass it on). The journey's first city = the store it waited at, else the phone's location.
 */
export async function activateCard(userId: string, a: Audience, spot: Spot | null): Promise<{ ok: string } | { error: string }> {
  if (!(await (await import("./relay-switch")).relayOn())) return { error: (await import("./relay-switch")).RELAY_PAUSED }; // campaign switched off (2026-12-30)
  const { currentPass } = await import("./pass-cards");
  const g = await currentPass();
  if (!g || AUDIENCE_OF[String(g.card.purpose)] !== a) return { error: "Tap your card or type its number and code first." };
  const card = g.card;
  if (a === "student") { const r = await studentReady(userId); if (!r.ready) return { error: `Not ready yet: ${r.missing}` }; }
  const own = await alreadyHas(userId, a, card.id);
  if (own) return { error: own };
  if ((await openHolds(card.id)).length) return { error: "Someone already has this card. Ask them to pass it to you." };
  if (!g.camp || passState(card, g.camp) !== "active") return { error: "That card isn't active right now." };
  if (a === "pro") { const full = await platinumFullFor(userId); if (full) return { error: full }; }
  const p = card.passPickupId ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, card.passPickupId) }) : null;
  const at = p && p.active ? p : null;
  if (!at && !spotOk(spot)) return { error: "Tap \"Use my location and activate\" — it adds your city to the card's journey." };
  const place = at ? { pickupId: at.id, cityName: at.cityName, lat: at.lat, lng: at.lng, locationSource: "pickup" as const } : await placeOf(spot as Spot);
  const [h] = await db.insert(passHolds).values({ cardId: card.id, campaignId: g.camp.id, seq: await nextSeq(card.id), userId, audience: a, via: "release", ...place, status: "linked" }).onConflictDoNothing().returning();
  if (!h) return { error: "This card was just claimed." };
  if (card.passPickupId) await db.update(nearestCardBatches).set({ passPickupId: null }).where(eq(nearestCardBatches.id, card.id));
  const { logActivity } = await import("./log");
  await logActivity({ actorUserId: userId, action: "relay.activated", targetType: "pass_card", targetId: card.id, after: { store: at?.name ?? null, city: h.cityName, audience: a } });
  const done = await completeIfReady(h);
  if (done.error) return { error: done.error };
  return { ok: done.done ? "Your card is activated." : "Activated. Finish your registration and verification to complete your claim." };
}

/** Platinum can't go past 10 in the pro's chosen city + main service (the guaranteed spot never overrides it). */
export async function platinumFullFor(userId: string) {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  if (!p?.slotCityId || !p.slotCategoryId) return null;
  const { slotCount, HARD_MAX_PER_CATEGORY } = await import("./slots");
  if ((await slotCount(p.slotCityId, p.slotCategoryId, userId)) >= HARD_MAX_PER_CATEGORY) return `That city and service is full (${HARD_MAX_PER_CATEGORY} of ${HARD_MAX_PER_CATEGORY}). A Platinum Card can't go past ${HARD_MAX_PER_CATEGORY} — it has to go to a professional in a service or city that still has room.`;
  return null;
}

// ───────────────────────── pass + link ─────────────────────────

/** "Pass the card": a 6-digit code for the next person (same code again if one is out). */
export async function startPass(userId: string, a: Audience): Promise<{ code: string; deadline: Date | null } | { error: string }> {
  const [h] = await db.select().from(passHolds).where(and(eq(passHolds.userId, userId), eq(passHolds.audience, a), eq(passHolds.status, "holding"))).limit(1);
  if (!h) return { error: `You don't have a ${CARD_NAME[a]} to pass right now.` };
  if (h.passCode) return { code: h.passCode, deadline: h.deadlineAt };
  let code = "";
  for (let i = 0; i < 20; i++) {
    code = String(randomInt(100000, 1000000));
    const clash = (await db.execute(sql`select 1 from pass_holds where pass_code = ${code} and status = 'holding' limit 1`)).rows.length;
    if (!clash) break;
  }
  await db.update(passHolds).set({ passCode: code, passCodeAt: new Date() }).where(eq(passHolds.id, h.id));
  const { logActivity } = await import("./log");
  await logActivity({ actorUserId: userId, action: "relay.pass_started", targetType: "pass_card", targetId: h.cardId, after: { audience: a } });
  return { code, deadline: h.deadlineAt };
}

export type Spot = { lat: number; lng: number };
const spotOk = (p: Spot | null | undefined): p is Spot => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

async function placeOf(p: Spot) {
  const { nearestCity } = await import("./live/city-coords");
  return { lat: p.lat, lng: p.lng, cityName: nearestCity(p.lng, p.lat), locationSource: "device" as const };
}

/** Shared checks before someone links to a card the holder is passing. */
/** One Black Card and one Golden Card per student (each kind counted on its own). */
async function alreadyHas(userId: string, a: Audience, cardId: string): Promise<string | null> {
  const { goldenFor } = await import("./golden");
  const golden = !!(await goldenFor(cardId));
  const mine = (await db.execute(sql`select 1 from pass_holds h where h.user_id = ${userId} and h.audience = ${a} and h.status <> 'expired'
      and ${golden ? sql`` : sql`not `}exists (select 1 from golden_cards gx where gx.relay_batch_id = h.card_id) limit 1`)).rows.length;
  if (golden && !mine && (await db.execute(sql`select 1 from golden_cards where claimed_by = ${userId} limit 1`)).rows.length) return "This account already has a Golden Card — it's one per student.";
  return mine ? (golden ? "This account already has a Golden Card — it's one per student." : `This account already has a ${CARD_NAME[a]} — it's one per ${a === "student" ? "student" : "professional"}.`) : null;
}

async function canTake(userId: string, a: Audience, prev: Hold): Promise<string | null> {
  if (prev.userId === userId) return "You can't pass the card to yourself.";
  if (prev.deadlineAt && prev.deadlineAt.getTime() < Date.now()) return "The time to pass this card has run out.";
  const others = (await openHolds(prev.cardId)).filter((x) => x.status === "linked" && x.userId !== userId);
  if (others.some((x) => x.approvedAt)) return "Someone else is already claiming this card.";
  if (others.length) return "Someone else just scanned this card and is waiting for the holder to approve. If that's not you, ask the holder to tap \"That's not them\", then try again.";
  const own = await alreadyHas(userId, a, prev.cardId);
  if (own) return own;
  if (a === "student") { const r = await studentReady(userId); if (!r.ready) return `Verify you're a student first.`; }
  if (a === "pro") { const full = await platinumFullFor(userId); if (full) return full; }
  return null;
}

async function linkTo(userId: string, a: Audience, prev: Hold, spot: Spot, approved: boolean) {
  const { card, camp } = await cardAndCamp(prev.cardId);
  if (!card || !camp || passState(card, camp) !== "active") return { error: "This card isn't active right now." } as const;
  // A scan that the holder turned down (or that timed out) can be tried again.
  await db.delete(passHolds).where(and(eq(passHolds.cardId, card.id), eq(passHolds.userId, userId), eq(passHolds.status, "expired"), sql`${passHolds.readyAt} is null`));
  const [h] = await db.insert(passHolds).values({ cardId: card.id, campaignId: camp.id, seq: await nextSeq(card.id), userId, audience: a, via: "pass", prevHoldId: prev.id,
    ...(await placeOf(spot)), approvedAt: approved ? new Date() : null, status: "linked" }).onConflictDoNothing().returning();
  if (!h) return { error: "Try again." } as const;
  const { logActivity } = await import("./log");
  await logActivity({ actorUserId: userId, action: "relay.linked", targetType: "pass_card", targetId: card.id, after: { audience: a, by: approved ? "code" : "scan", city: h.cityName } });
  return { h, card, camp } as const;
}

/** Backup: the next person types the 6-digit code from the holder's screen (counts as the holder's approval). */
export async function linkByCode(userId: string, a: Audience, code: string, spot: Spot | null): Promise<{ ok: string } | { error: string }> {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return { error: "Type the 6-digit code from the person who gave you the card." };
  if (!spotOk(spot)) return { error: "Tap \"Use my location\" first — it records where the card was passed." };
  const [prev] = await db.select().from(passHolds).where(and(eq(passHolds.passCode, c), eq(passHolds.status, "holding"), eq(passHolds.audience, a))).limit(1);
  if (!prev) return { error: "That code isn't right, or the card has already moved on." };
  const why = await canTake(userId, a, prev);
  if (why) return { error: why };
  const r = await linkTo(userId, a, prev, spot, true);
  if ("error" in r) return { error: r.error ?? "Try again." };
  const done = await completeIfReady(r.h);
  if (!done.done) await tellPerson(prev.userId, a, "Your code was entered", `The next ${a === "student" ? "student" : "professional"} typed your code. Help them finish — your ${a === "student" ? "Black Card reward" : "guaranteed spot"} is secured the moment they're done.`);
  return { ok: done.done ? `You have ${r.card.passLabel ?? `the ${CARD_NAME[a]}`}!` : `Card linked. Finish registering within ${r.camp.verifyDays} days to complete your claim.` };
}

/** Main path: the next person scanned the card (cookie) → their location → the holder is asked to Approve. */
export async function linkByScan(userId: string, a: Audience, spot: Spot | null): Promise<{ ok: string } | { error: string }> {
  if (!spotOk(spot)) return { error: "Tap \"Use my location\" — it records where the card was passed." };
  const ctx = await relayContext(userId, a);
  if (!ctx || ctx.mode !== "incoming") return { error: "Scan the QR on the card again, then try once more." };
  const [prev] = await db.select().from(passHolds).where(eq(passHolds.id, ctx.prevHoldId));
  if (!prev || prev.status !== "holding") return { error: "This card isn't being passed right now." };
  const why = await canTake(userId, a, prev);
  if (why) return { error: why };
  const r = await linkTo(userId, a, prev, spot, false);
  if ("error" in r) return { error: r.error ?? "Try again." };
  const me = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { firstName: true, lastName: true } });
  const who = `${me?.firstName?.trim() || "Someone"}${me?.lastName ? ` ${me.lastName.trim()[0]}.` : ""}`;
  await tellPerson(prev.userId, a, `${who} wants to claim your card`, `${who} scanned ${r.card.passLabel ?? "your card"}. Open Nearest and tap "Yes, approve" if this is the person you're passing it to.`);
  return { ok: `Almost done — ${ctx.holder} needs to tap Approve on their phone.` };
}

/** The holder answers "Is this the person you're passing it to?" */
export async function answerHandoff(holderId: string, holdId: string, yes: boolean): Promise<{ ok: string } | { error: string }> {
  const [h] = await db.select().from(passHolds).where(and(eq(passHolds.id, holdId), eq(passHolds.status, "linked"))).limit(1);
  if (!h || !h.prevHoldId || h.approvedAt) return { error: "That request is no longer waiting." };
  const [prev] = await db.select().from(passHolds).where(eq(passHolds.id, h.prevHoldId));
  if (!prev || prev.userId !== holderId || prev.status !== "holding") return { error: "That request is no longer waiting." };
  const a = h.audience as Audience;
  const { logActivity } = await import("./log");
  if (!yes) {
    await db.update(passHolds).set({ status: "expired", expiredAt: new Date(), expireReason: "The card holder said this wasn't them" }).where(and(eq(passHolds.id, h.id), eq(passHolds.status, "linked")));
    await logActivity({ actorUserId: holderId, action: "relay.handoff_declined", targetType: "pass_card", targetId: h.cardId });
    await tellPerson(h.userId, a, "The card holder didn't approve", "The person holding the card said the request wasn't from the person they're passing it to. If that's a mistake, scan the card again while you're together.");
    return { ok: "Turned down. Have the right person scan the card." };
  }
  const r = await db.update(passHolds).set({ approvedAt: new Date() }).where(and(eq(passHolds.id, h.id), eq(passHolds.status, "linked"), sql`${passHolds.approvedAt} is null`)).returning();
  if (!r.length) return { error: "That request is no longer waiting." };
  await logActivity({ actorUserId: holderId, action: "relay.handoff_approved", targetType: "pass_card", targetId: h.cardId });
  const done = await completeIfReady(r[0]);
  if (!done.done) await tellPerson(h.userId, a, "Approved — finish registering", `The card holder approved. Finish registering and verifying to complete your claim.`);
  return { ok: done.done ? "Approved. They have the card now and your reward is confirmed." : "Approved. Once they finish registering, your reward is confirmed." };
}

/**
 * Where a student goes when they finish a verification step: back to their Gold Card (Cards) when they came from a
 * card or store QR, or already have a card waiting on them. Null → the normal next page.
 */
export async function relayNext(userId: string): Promise<string | null> {
  if ((await db.execute(sql`select 1 from pass_holds where user_id = ${userId} and status in ('linked','holding') limit 1`)).rows.length) return "/cards";
  return (await relayContext(userId, "student").catch(() => null)) ? "/cards" : null;
}

/**
 * The card this person scanned (cookie from /gc/<code> or a store QR) and what it means for them:
 * release = it's waiting at a store (the employee releases it on this screen);
 * incoming = someone is passing it (they share their location, then the holder approves).
 */
export async function relayContext(userId: string, a: Audience): Promise<null
  | { mode: "release"; cardId: string; label: string; pickupId: string | null; pickup: string | null; city: string | null; total: number; claimed: number }
  | { mode: "incoming"; cardId: string; label: string; prevHoldId: string; holder: string; total: number; claimed: number; waiting: boolean }> {
  if (!(await (await import("./relay-switch")).relayOn())) return null; // campaign switched off (2026-12-30)
  const { currentPass } = await import("./pass-cards");
  const g = await currentPass();
  if (!g || AUDIENCE_OF[String(g.card.purpose)] !== a) return null;
  const card = g.card;
  const label = card.passLabel ? relayLabel(card.passLabel) : CARD_NAME[a];
  const holds = await openHolds(card.id);
  if (!holds.length) {
    // Nobody has it yet (2026-12-22): the student taps "Activate my card" — no store employee. A store it waits at is optional.
    const p = card.passPickupId ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, card.passPickupId) }) : null;
    const at = p && p.active ? p : null;
    return { mode: "release", cardId: card.id, label, pickupId: at?.id ?? null, pickup: at?.name ?? null, city: at?.cityName ?? null, total: card.count, claimed: card.claimed };
  }
  const prev = holds.find((x) => x.status === "holding" && x.userId !== userId);
  if (!prev) return null;
  const n = await nameOf(prev.userId);
  const waiting = holds.some((x) => x.status === "linked" && x.userId === userId && !x.approvedAt);
  return { mode: "incoming", cardId: card.id, label, prevHoldId: prev.id, holder: n.first === "there" ? "The card holder" : n.first, total: card.count, claimed: card.claimed, waiting };
}

// ───────────────────────── expiry (cron) ─────────────────────────

async function expireHold(h: Hold, reason: string) {
  const a = h.audience as Audience;
  const { card } = await cardAndCamp(h.cardId);
  const r = await db.update(passHolds).set({ status: "expired", expiredAt: new Date(), expireReason: reason }).where(and(eq(passHolds.id, h.id), sql`${passHolds.status} in ('linked','holding')`)).returning({ id: passHolds.id });
  if (!r.length) return false;
  if (h.status === "holding" && card) {
    // The gift goes back to the card; a pending voucher is turned off.
    if (h.rewardCardId) await db.execute(sql`update nearest_cards set status = 'off' where id = ${h.rewardCardId} and status = 'pending'`);
    await giveGiftBack(card);
    if (a === "pro") await dropPlatinumSpot(h.userId);
  }
  return true;
}

/**
 * A card reported lost (2026-12-04): anyone mid-claim with it is ended (the holder's pending reward runs out, the claim
 * goes back on the card) and told why. Confirmed rewards are never touched.
 */
export async function endHoldsForLostCard(cardId: string) {
  const open = await db.select().from(passHolds).where(and(eq(passHolds.cardId, cardId), sql`${passHolds.status} in ('linked','holding')`));
  let n = 0;
  for (const h of open) {
    if (await expireHold(h, "The card was reported lost")) {
      n++;
      await tellPerson(h.userId, h.audience as Audience, `${CARD_NAME[h.audience as Audience]} reported lost`, "This card was reported lost, so it can't be passed on anymore. A new card is going back to the store where it started.");
    }
  }
  return n;
}

/** A pro whose Platinum hold expired: if they took a spot past the city's normal opening, it's released. */
async function dropPlatinumSpot(userId: string) {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  if (!p?.slotCityId || !p.slotCategoryId || !p.entryPaidAt || p.placementReleasedAt) return;
  const { slotCount, categoryCap } = await import("./slots");
  if ((await slotCount(p.slotCityId, p.slotCategoryId, userId)) >= (await categoryCap(p.slotCityId, p.slotCategoryId))) {
    await db.update(professionalProfiles).set({ placementReleasedAt: new Date() }).where(eq(professionalProfiles.userId, userId));
  }
}

/** Cron sweep: finish anyone now verified; expire missed deadlines; mark stalled cards inactive and tell the owner. */
export async function runPassRelay() {
  let completed = 0, expired = 0;
  if (!(await (await import("./relay-switch")).relayOn())) return { completed, expired, paused: true }; // switched off: deadlines frozen (2026-12-30)
  const linked = await db.select().from(passHolds).where(eq(passHolds.status, "linked"));
  for (const h of linked) {
    // A scan the holder never answered: dropped after 24 hours (nobody loses anything).
    if (h.via === "pass" && !h.approvedAt) {
      if (Date.now() - h.linkedAt.getTime() > 86_400_000) await db.update(passHolds).set({ status: "expired", expiredAt: new Date(), expireReason: "The card holder didn't approve in time" }).where(and(eq(passHolds.id, h.id), eq(passHolds.status, "linked")));
      continue;
    }
    if ((await completeIfReady(h)).done) { completed++; continue; }
    const camp = await db.query.passCampaigns.findFirst({ where: eq(passCampaigns.id, h.campaignId) });
    const days = camp?.verifyDays ?? 7;
    if (Date.now() - h.linkedAt.getTime() > days * 86_400_000) {
      if (await expireHold(h, `Didn't finish registering within ${days} days`)) {
        expired++;
        await tellPerson(h.userId, h.audience as Audience, `Your ${CARD_NAME[h.audience as Audience]} claim ran out`, `You didn't finish registering and verifying within ${days} days, so the claim ran out.`);
        // The person who passed it to them loses the pending reward too — their spot needed the next person to finish.
        if (h.prevHoldId) {
          const prev = await db.query.passHolds.findFirst({ where: eq(passHolds.id, h.prevHoldId) });
          if (prev && prev.status === "holding" && await expireHold(prev, "The next person didn't finish registering")) {
            await tellPerson(prev.userId, prev.audience as Audience, "Your pending reward ran out", `The person you passed the card to didn't finish registering in time, so your ${prev.audience === "student" ? "Black Card reward" : "guaranteed spot"} ran out.`);
          }
        }
        await stall(h.cardId, "The next person didn't finish registering in time.");
      }
    }
  }
  const holding = await db.select().from(passHolds).where(and(eq(passHolds.status, "holding"), sql`${passHolds.deadlineAt} < now()`));
  for (const h of holding) {
    const hasNext = (await db.execute(sql`select 1 from pass_holds where prev_hold_id = ${h.id} and status = 'linked' and approved_at is not null limit 1`)).rows.length;
    if (hasNext) continue; // the next person is finishing — their own deadline decides
    if (await expireHold(h, "Didn't pass the card in time")) {
      expired++;
      await tellPerson(h.userId, h.audience as Audience, "Your pending reward ran out", `The card wasn't passed on in time, so your ${h.audience === "student" ? "Black Card reward" : "guaranteed spot"} ran out.`);
      await stall(h.cardId, "The card wasn't passed on in time.");
    }
  }
  return { completed, expired };
}

/** The card stopped moving: INACTIVE (no new claims) + bell/email to the owner, who decides what happens next. */
async function stall(cardId: string, why: string) {
  const r = await db.update(nearestCardBatches).set({ status: "inactive" }).where(and(eq(nearestCardBatches.id, cardId), eq(nearestCardBatches.status, "active"))).returning({ label: nearestCardBatches.passLabel, count: nearestCardBatches.count, claimed: nearestCardBatches.claimed });
  if (!r.length) return;
  await tellOwner(`${r[0].label ?? "A relay card"} is inactive`, `${why}\n${r[0].count - r[0].claimed} gifts are left on it. Put it back at a pickup, or move the remaining gifts to a new card in another city.`);
}

// ───────────────────────── account view ─────────────────────────

export type MyRelay = {
  audience: Audience; ready: { ready: boolean; missing?: string; href?: string };
  hold: null | { id: string; status: string; label: string; deadline: string | null; passCode: string | null; verifyBy: string | null; reward: string | null; cityName: string | null; nextLinked: boolean;
    total: number; claimed: number; approve: { id: string; name: string; city: string | null } | null; waitingApproval: boolean };
  pickups: { id: string; name: string; city: string | null; label: string | null }[];
};

/** Everything the account banner needs (and finishes a linked claim if they're now ready). */
export async function myRelay(userId: string, a: Audience): Promise<MyRelay> {
  let [h] = await db.select().from(passHolds).where(and(eq(passHolds.userId, userId), eq(passHolds.audience, a), sql`${passHolds.status} <> 'expired'`)).orderBy(sql`case when ${passHolds.status} in ('linked','holding') then 0 else 1 end`, sql`${passHolds.createdAt} desc`).limit(1);
  if (h?.status === "linked" && (await completeIfReady(h)).done) [h] = await db.select().from(passHolds).where(eq(passHolds.id, h.id));
  const ready = await readyFor(userId, a);
  const pickups = h ? [] : (await waitingPickups(a)).map((p) => ({ id: p.id, name: p.kind === "owner" ? `${p.name} (Nearest team)` : p.name, city: p.city, label: p.label }));
  if (!h) return { audience: a, ready, hold: null, pickups };
  const card = await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, h.cardId), columns: { passLabel: true, count: true, claimed: true } });
  const camp = await db.query.passCampaigns.findFirst({ where: eq(passCampaigns.id, h.campaignId), columns: { verifyDays: true } });
  const reward = h.rewardCardId ? ((await db.execute(sql`select status from nearest_cards where id = ${h.rewardCardId}`)).rows[0] as { status: string } | undefined)?.status ?? null : null;
  const nextLinked = (await db.execute(sql`select 1 from pass_holds where prev_hold_id = ${h.id} and status = 'linked' and approved_at is not null limit 1`)).rows.length > 0;
  const ask = h.status === "holding" ? ((await db.execute(sql`select h.id, h.city_name, u.first_name, u.last_name from pass_holds h join users u on u.id = h.user_id
    where h.prev_hold_id = ${h.id} and h.status = 'linked' and h.approved_at is null order by h.linked_at desc limit 1`)).rows[0] as { id: string; city_name: string | null; first_name: string | null; last_name: string | null } | undefined) : undefined;
  return { audience: a, ready, pickups, hold: {
    id: h.id, status: h.status, label: card?.passLabel ? relayLabel(card.passLabel) : CARD_NAME[a], deadline: h.deadlineAt?.toISOString() ?? null, passCode: h.passCode,
    verifyBy: h.status === "linked" ? new Date(h.linkedAt.getTime() + (camp?.verifyDays ?? 7) * 86_400_000).toISOString() : null,
    reward, cityName: h.cityName, nextLinked, total: card?.count ?? 0, claimed: card?.claimed ?? 0,
    approve: ask ? { id: ask.id, name: `${ask.first_name?.trim() || "Someone"}${ask.last_name ? ` ${ask.last_name.trim()[0]}.` : ""}`, city: ask.city_name } : null,
    waitingApproval: h.status === "linked" && h.via === "pass" && !h.approvedAt } };
}

/**
 * Who to pass a Platinum Card to: services with room left (under 10) in the holder's city, and whether their own is
 * now full ("you're the last one in this category"). Students get general tips (the UI adds them).
 */
export async function passSuggestions(userId: string) {
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, userId) });
  const cityId = p?.cityId ?? p?.slotCityId;
  if (!cityId) return null;
  const { slotCount, HARD_MAX_PER_CATEGORY } = await import("./slots");
  const city = await db.query.cities.findFirst({ where: eq(cities.id, cityId) });
  const cats = (await db.execute(sql`select id, name from categories where active and name <> 'Other' order by name`)).rows as { id: number; name: string }[];
  const rows = await Promise.all(cats.map(async (c) => ({ ...c, taken: await slotCount(cityId, c.id) })));
  const mine = rows.find((r) => r.id === p?.slotCategoryId) ?? null;
  return { city: city?.name ?? "your city", max: HARD_MAX_PER_CATEGORY, mineFull: mine ? mine.taken >= HARD_MAX_PER_CATEGORY : false, mine: mine?.name ?? null,
    open: rows.filter((r) => r.taken < HARD_MAX_PER_CATEGORY).map((r) => ({ name: r.name, left: HARD_MAX_PER_CATEGORY - r.taken })) };
}

// ───────────────────────── public map ─────────────────────────

export type MapCard = {
  id: string; label: string; audience: Audience; state: PassState | "retired" | "inactive"; stateLabel: string; launchCity: string | null;
  lastCity: string | null; lastAt: string | null; total: number; claimed: number; remaining: number; handoffs: number; countdown: string | null;
  waitingAt: string | null; point: [number, number] | null; replacedBy: string | null; replaces: string | null;
  available: boolean; waitingAddress: string | null; directions: string | null;
  journey: { seq: number; city: string | null; at: string; event: string; who: string; point: [number, number] | null }[];
};

/** Public card data — cards that have launched (not drafts / stopped), cities only, people as "Student #3". */
export async function relayMapCards(): Promise<MapCard[]> {
  const { cityPoint } = await import("./live/city-coords");
  const cards = (await db.execute(sql`select b.*, c.status as camp_status, c.valid_thru as camp_valid, c.total_cap, c.claimed as camp_claimed, c.kind as camp_kind,
      p.name as pickup_name, p.kind as pickup_kind, (p.public and p.materials_at is not null) as pickup_public, p.public as pickup_listed, p.city_name as pickup_city, p.lat as pickup_lat, p.lng as pickup_lng, p.street as pickup_street, p.zip as pickup_zip,
      exists (select 1 from pass_holds oh where oh.card_id = b.id and oh.status in ('linked','holding')) as moving,
      (select regexp_replace(b2.pass_label, '^Gold', 'Black') from nearest_card_batches b2 where b2.id = b.pass_replaced_by) as replaced_by_label,
      (select regexp_replace(b3.pass_label, '^Gold', 'Black') from nearest_card_batches b3 where b3.id = b.pass_replaces) as replaces_label
    from nearest_card_batches b join pass_campaigns c on c.id = b.pass_campaign_id left join pass_pickups p on p.id = b.pass_pickup_id
    where b.purpose = 'gold' and not b.draft and c.status <> 'draft' and b.status <> 'stopped' and not exists (select 1 from golden_cards gx where gx.relay_batch_id = b.id) order by b.created_at`)).rows as Record<string, unknown>[];
  const out: MapCard[] = [];
  for (const b of cards) {
    const holds = (await db.execute(sql`select seq, status, via, city_name, coalesce(ready_at, linked_at) as at, ready_at, deadline_at from pass_holds
      where card_id = ${b.id as string} and status in ('holding','confirmed','last') order by seq`)).rows as { seq: number; status: string; via: string; city_name: string | null; at: string; ready_at: string | null; deadline_at: string | null }[];
    const a = AUDIENCE_OF[String(b.purpose)] ?? "student";
    const who = a === "student" ? "Student" : "Professional";
    const launch = (b.pass_launch_city as string | null) ?? (b.pickup_city as string | null) ?? holds[0]?.city_name ?? null;
    const journey: MapCard["journey"] = [];
    if (launch) journey.push({ seq: 0, city: launch, at: new Date(b.created_at as string).toISOString(), event: b.replaces_label ? `Relay continues from ${b.replaces_label}` : "Launched", who: "", point: cityPoint(launch) });
    holds.forEach((h, i) => journey.push({ seq: h.seq, city: h.city_name ? `${h.city_name}, TX` : "Location unavailable", at: new Date(h.at).toISOString(), event: `Stop ${i + 1} — ${h.via === "release" ? "First pickup" : "Successful handoff"}`, who: `${who} #${i + 1}`, point: cityPoint(h.city_name) }));
    const card = { ...b, validThru: new Date(b.valid_thru as string), claimed: Number(b.claimed), count: Number(b.count) } as unknown as Card; // raw row → the fields passState reads
    const camp = { status: b.camp_status, validThru: new Date(b.camp_valid as string), totalCap: b.total_cap, claimed: b.camp_claimed } as unknown as typeof passCampaigns.$inferSelect;
    const st = b.status === "retired" ? "retired" : b.status === "inactive" ? "inactive" : passState(card, camp);
    if (b.status === "inactive") journey.push({ seq: 999, city: holds.at(-1)?.city_name ?? launch, at: new Date().toISOString(), event: "Stopped moving — inactive", who: "", point: null });
    if (b.status === "retired" && b.replaced_by_label) journey.push({ seq: 1000, city: null, at: new Date().toISOString(), event: `Retired — the relay continues on ${b.replaced_by_label}`, who: "", point: null });
    const current = holds.filter((h) => h.status === "holding").at(-1);
    const waitingAt = b.pass_pickup_id && b.pickup_listed && b.pickup_kind === "business" ? String(b.pickup_name) : b.pass_pickup_id ? `${b.pickup_city ?? "A pickup"}` : null;
    const lastCity = holds.at(-1)?.city_name ? `${holds.at(-1)!.city_name}, TX` : null;
    // Only a card sitting at a public store, with nobody mid-claim, is "available" — a circulating card never is.
    const available = !!b.pass_pickup_id && !b.moving && st === "active";
    const pub = !!b.pass_pickup_id && !!b.pickup_public && b.pickup_kind === "business";
    const waitingAddress = pub ? [b.pickup_street, b.pickup_city, b.pickup_zip ? `TX ${b.pickup_zip}` : "TX"].filter(Boolean).join(", ") : null;
    const directions = pub ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(b.pickup_lat != null ? `${b.pickup_lat},${b.pickup_lng}` : `${b.pickup_name}, ${waitingAddress}`)}` : null;
    const point: [number, number] | null = b.pass_pickup_id && b.pickup_public && b.pickup_lng != null ? [Number(b.pickup_lng), Number(b.pickup_lat)] : cityPoint(holds.at(-1)?.city_name ?? (b.pickup_city as string | null) ?? launch);
    out.push({
      id: String(b.id), label: relayLabel(b.pass_label as string | null), audience: a, state: st, stateLabel: st === "retired" ? "Retired" : st === "inactive" ? "Inactive" : PASS_STATE_LABEL[st as PassState],
      launchCity: launch, lastCity, lastAt: holds.at(-1)?.at ? new Date(holds.at(-1)!.at).toISOString() : null,
      total: Number(b.count), claimed: Number(b.claimed), remaining: Math.max(0, Number(b.count) - Number(b.claimed)),
      handoffs: holds.filter((h) => h.via === "pass").length, countdown: current?.deadline_at ? new Date(current.deadline_at).toISOString() : null,
      waitingAt, point, replacedBy: (b.replaced_by_label as string | null) ?? null, replaces: (b.replaces_label as string | null) ?? null, journey,
      available, waitingAddress, directions,
    });
  }
  return out;
}
