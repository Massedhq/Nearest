import "server-only";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { db, nearestCardBatches, passCampaigns } from "@/db";

/**
 * GRANTED GOLD — Student Pass-Along Card (2026-12-01, owner). Main owner only. A Gold campaign (pass_campaigns) holds
 * physical Gold cards; each card is a nearest_card_batches row (purpose "gold", kind "free"): its own 16-digit number,
 * its own 4-digit code, its own QR (/gc/<pass_code>), its own claim limit (count) and claimed balance, its own status.
 *
 * Claim = scan → vote (the normal vote, channel "gold") → create or sign into an account → ONLY THEN one free-service
 * voucher is added (activateVoucher, at claimVote / signed-in vote). Scanning or voting alone never uses a claim.
 * One Gold reward per student per campaign (plus the existing one-free-service-voucher-per-student rule). The card's
 * claimed count and the campaign's total go up in the SAME statement as the voucher, with the campaign row locked, so
 * two people at once can never pass either limit; the last claim flips the card (and the campaign) to "maxed".
 * Paused / stopped / maxed / draft / past Valid thru → no new rewards; rewards already given stay on accounts.
 */
export const PASS_COOKIE = "nearest_gold";
export const PASS_COOKIE_HOURS = 24; // long enough to vote, sign up and verify (2026-12-03)

export type PassState = "draft" | "active" | "paused" | "stopped" | "maxed" | "ended" | "inactive" | "retired";
export const PASS_STATE_LABEL: Record<PassState, string> = { draft: "Draft", active: "Active", paused: "Paused", stopped: "Stopped", maxed: "Maxed out", ended: "Past Valid thru", inactive: "Inactive", retired: "Retired" };

/** What a student sees when the card can't give a reward right now (the vote and sign-up still work). */
export const PASS_MESSAGE: Record<Exclude<PassState, "active">, { title: string; body?: string }> = {
  paused: { title: "THIS GRANTED CARD IS CURRENTLY PAUSED.", body: "You can still vote and create your free Nearest account." },
  stopped: { title: "THIS GRANTED CARD IS NO LONGER ACTIVE.", body: "You can still vote and create your free Nearest account." },
  draft: { title: "THIS GRANTED CARD IS NO LONGER ACTIVE.", body: "You can still vote and create your free Nearest account." },
  ended: { title: "THIS GRANTED CARD IS NO LONGER ACTIVE.", body: "You can still vote and create your free Nearest account." },
  inactive: { title: "THIS GRANTED CARD IS CURRENTLY INACTIVE.", body: "It stopped moving. You can still vote and create your free Nearest account." },
  retired: { title: "THIS GRANTED CARD HAS BEEN RETIRED.", body: "The relay continues on another card. You can still vote and create your free Nearest account." },
  maxed: { title: "MAXED OUT", body: "All available GRANTED benefits on this card have been claimed. The card can no longer issue additional benefits. You can still vote and create your free Nearest account." },
};

type Card = typeof nearestCardBatches.$inferSelect;
type Camp = typeof passCampaigns.$inferSelect;

/** One card's state: the campaign's state wins when it isn't active; then the card's own; then its balance. */
export function passState(card: Card, camp: Camp | null | undefined): PassState {
  if (!camp) return "stopped";
  if (camp.status === "stopped" || card.status === "stopped") return "stopped";
  if (card.status === "retired") return "retired";
  if (card.status === "inactive") return "inactive";
  if (camp.status === "draft" || card.draft) return "draft";
  if (camp.status === "paused" || card.status === "paused") return "paused";
  if (card.status === "maxed" || card.claimed >= card.count) return "maxed";
  if (camp.status === "maxed" || (camp.totalCap != null && camp.claimed >= camp.totalCap)) return "maxed";
  if (card.validThru.getTime() < Date.now() || camp.validThru.getTime() < Date.now()) return "ended";
  return card.status === "active" && camp.status === "active" ? "active" : "stopped";
}

export async function passCampaign(id: string | null | undefined) {
  if (!id) return null;
  return (await db.select().from(passCampaigns).where(eq(passCampaigns.id, id)).limit(1))[0] ?? null;
}

/** A Gold card by its QR id, with its campaign and state. */
export async function passByCode(code: string) {
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const card = (await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.passCode, code)).limit(1))[0];
  if (!card || (card.purpose !== "gold" && card.purpose !== "platinum")) return null;
  const camp = await passCampaign(card.passCampaignId);
  return { card, camp, state: passState(card, camp) };
}

/** The Gold card this browser scanned (cookie) — whatever its state (the page shows the message). */
export async function currentPass() {
  return passByCode((await cookies()).get(PASS_COOKIE)?.value ?? "");
}

/**
 * The claim itself, used by activateVoucher for Gold cards: card + campaign limits and statuses checked and raised in
 * ONE statement (the campaign row is locked first, so concurrent claims queue). Returns the new nearest_cards id, or
 * null when nothing was left / the card or campaign isn't active.
 */
export async function claimPassSlot(card: Card, userId: string) {
  const r = await db.execute(sql`with camp as (
      select id from pass_campaigns where id = ${card.passCampaignId} and status = 'active' and valid_thru >= now()
        and (total_cap is null or claimed < total_cap) for update),
    slot as (
      update nearest_card_batches set claimed = claimed + 1, status = case when claimed + 1 >= count then 'maxed' else status end
      where id = ${card.id} and purpose = 'gold' and status = 'active' and not draft and valid_thru >= now() and claimed < count
        and exists (select 1 from camp) returning id),
    total as (
      update pass_campaigns set claimed = claimed + 1, status = case when total_cap is not null and claimed + 1 >= total_cap then 'maxed' else status end
      where id in (select id from camp) and exists (select 1 from slot) returning id)
    insert into nearest_cards (batch_id, number, code, status, student_id, activated_at, shared)
    select ${card.id}, ${card.sharedNumber}, ${card.sharedCode}, 'activated', ${userId}, now(), true from slot, total
    on conflict do nothing returning id`);
  return (r.rows[0] as { id: string } | undefined)?.id ?? null;
}

/** Give a claim back (same student twice at the same moment). */
export async function releasePassSlot(card: Card) {
  await db.execute(sql`update nearest_card_batches set claimed = greatest(claimed - 1, 0), status = case when status = 'maxed' then 'active' else status end where id = ${card.id}`);
  await db.execute(sql`update pass_campaigns set claimed = greatest(claimed - 1, 0), status = case when status = 'maxed' then 'active' else status end where id = ${card.passCampaignId}`);
}

/** Does this student already have a Gold reward from this campaign (any card)? */
export async function hasPassReward(userId: string, campaignId: string) {
  return (await db.execute(sql`select 1 from nearest_cards c join nearest_card_batches b on b.id = c.batch_id
    where c.shared and c.student_id = ${userId} and b.pass_campaign_id = ${campaignId} limit 1`)).rows.length > 0;
}

/** Per-card numbers for the dashboard — all from real records (claims = vouchers on accounts, never scans). */
export async function passCards(campaignId: string) {
  return (await db.execute(sql`select b.id, b.pass_label as label, b.shared_number as number, b.shared_code as code, b.count, b.claimed, b.status, b.draft,
      b.valid_thru as "validThru", b.pass_code as "passCode", b.pass_opens as scans, b.pass_pickup_id as "passPickupId",
      b.claimed as vouchers,
      (select count(*) from student_votes v where v.pass_card_id = b.id)::int as votes,
      (select count(*) from student_votes v where v.pass_card_id = b.id and v.user_id is not null)::int as registered,
      (select count(*) from nearest_cards c where c.batch_id = b.id and c.shared and c.credit_id is not null)::int as redeemed
    from nearest_card_batches b where b.purpose in ('gold','platinum') and b.pass_campaign_id = ${campaignId} and not exists (select 1 from golden_cards gx where gx.relay_batch_id = b.id) order by b.created_at`)).rows as
    { id: string; label: string | null; number: string; code: string; count: number; claimed: number; status: string; draft: boolean; validThru: string; passCode: string; passPickupId: string | null; scans: number; vouchers: number; votes: number; registered: number; redeemed: number }[];
}

/** Campaign-wide analytics: cards, claims, scans, votes, accounts, redemptions, bookings after, and by city. */
export async function passReport(campaignId: string) {
  const r = (await db.execute(sql`with cards as (select id, count, claimed, pass_opens from nearest_card_batches where purpose in ('gold','platinum') and pass_campaign_id = ${campaignId})
    select (select count(*) from cards)::int as cards, (select coalesce(sum(count), 0) from cards)::int as available,
      (select coalesce(sum(claimed), 0) from cards)::int as used,
      (select coalesce(sum(pass_opens), 0) from cards)::int as scans,
      (select count(*) from student_votes v where v.pass_card_id in (select id from cards))::int as votes,
      (select count(*) from student_votes v where v.pass_card_id in (select id from cards) and v.user_id is not null)::int as accounts,
      (select count(*) from nearest_cards c where c.shared and c.credit_id is not null and c.batch_id in (select id from cards))::int as redeemed,
      (select count(distinct bk.id) from bookings bk join student_votes v on v.user_id = bk.student_id
        where v.pass_card_id in (select id from cards) and bk.status = 'completed' and bk.created_at >= v.created_at)::int as bookings`)).rows[0] as
    { cards: number; available: number; used: number; scans: number; votes: number; accounts: number; redeemed: number; bookings: number };
  const cities = (await db.execute(sql`select ci.name as city, count(*)::int as votes, count(*) filter (where v.user_id is not null)::int as accounts,
      count(c.id)::int as vouchers, count(c.id) filter (where c.credit_id is not null)::int as redeemed
    from student_votes v join nearest_card_batches b on b.id = v.pass_card_id left join cities ci on ci.id = v.city_id
    left join nearest_cards c on c.batch_id = b.id and c.shared and c.student_id = v.user_id
    where b.pass_campaign_id = ${campaignId} group by ci.name order by votes desc limit 60`)).rows as { city: string | null; votes: number; accounts: number; vouchers: number; redeemed: number }[];
  return { ...r, cities };
}
