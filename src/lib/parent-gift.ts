import "server-only";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { db, giftLinks, nearestCardBatches } from "@/db";

/**
 * NEAREST GRANTED — PARENT GIFT REFERRAL (2026-12-01, owner). The main owner's own campaign, nobody else's:
 * - one campaign = a nearest_card_batches row with purpose "gift", kind "free", its OWN 16-digit number (made by Nearest,
 *   never a distributor's) and a 4-digit security code the main owner picks (8888, 7777…) — stored on the campaign,
 *   shown only on the main owner's page;
 * - the printed card's QR is a gift link (usenearest.com/g/<code>, gift_links) — a random server-side id, never the number
 *   or code. Several links can point to one campaign (one per card run) so each run can be tracked;
 * - the student scans → votes (the normal vote, channel "gift") → creates or signs into their account → the free-service
 *   voucher is added automatically (activateVoucher: one per student per campaign, one free-service voucher per student,
 *   the campaign's claim limit counted atomically). No wheel, no scratch-off, nothing random.
 * - the voucher covers the professional's designated free service in full (cardValue) — deposit and booking fee stay
 *   payable — and it stays on the account until used or the campaign's Valid thru; it's never released for not verifying.
 * Because every card shares one QR, the QR is not proof a card was handed out — claims are limited per student and by
 * the campaign's count.
 */
export const GIFT_COOKIE = "nearest_gift";
export const GIFT_COOKIE_HOURS = 2;

/** A gift link by its QR code, with its campaign. */
export async function giftByCode(code: string) {
  if (!/^[0-9a-f]{10}$/.test(code)) return null;
  const l = (await db.select().from(giftLinks).where(eq(giftLinks.code, code)).limit(1))[0];
  if (!l) return null;
  const b = (await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.id, l.batchId)).limit(1))[0];
  return b?.purpose === "gift" ? { link: l, batch: b } : null;
}

/** Is a gift campaign open (on, published, not past Valid thru, free services left)? */
export const giftOpen = (b: typeof nearestCardBatches.$inferSelect) => b.status === "active" && !b.draft && b.validThru.getTime() >= Date.now() && b.claimed < b.count;

/** The gift link this browser came from (cookie), when the link is on and its campaign still open. */
export async function currentGift() {
  const code = (await cookies()).get(GIFT_COOKIE)?.value ?? "";
  const g = await giftByCode(code);
  if (!g || !g.link.active || !giftOpen(g.batch)) return null;
  return g;
}

/** Everything the Parent Gift page shows for one campaign. */
export async function giftReport(batchId: string) {
  const r = (await db.execute(sql`select
      (select coalesce(sum(opens), 0) from gift_links where batch_id = ${batchId})::int as scans,
      (select coalesce(sum(cards_given), 0) from gift_links where batch_id = ${batchId})::int as "cardsGiven",
      (select count(*) from student_votes v join gift_links l on l.id = v.gift_link_id where l.batch_id = ${batchId})::int as votes,
      (select count(*) from student_votes v join gift_links l on l.id = v.gift_link_id where l.batch_id = ${batchId} and v.user_id is not null)::int as accounts,
      (select count(*) from nearest_cards c where c.batch_id = ${batchId} and c.shared)::int as assigned,
      (select count(*) from nearest_cards c where c.batch_id = ${batchId} and c.shared and c.credit_id is not null)::int as redeemed,
      (select count(*) from nearest_cards c where c.batch_id = ${batchId} and c.shared and c.credit_id is null and c.status = 'activated' and c.used_booking_id is null
        and not exists (select 1 from professional_profiles pp join users pu on pu.id = pp.user_id
          join student_profiles sp on sp.user_id = c.student_id join schools sc on sc.id = sp.school_id
          where pp.campaign_choice = 'agreed' and pp.searchable and pp.city_id = sc.city_id))::int as "waiting"`)).rows[0] as
    { scans: number; cardsGiven: number; votes: number; accounts: number; assigned: number; redeemed: number; waiting: number };
  const cities = (await db.execute(sql`select ci.name as city,
      count(distinct v.id)::int as votes,
      count(distinct v.id) filter (where v.user_id is not null)::int as accounts,
      count(distinct c.id)::int as claims,
      count(distinct c.id) filter (where c.credit_id is null and c.status = 'activated')::int as pending
    from student_votes v join gift_links l on l.id = v.gift_link_id left join cities ci on ci.id = v.city_id
    left join nearest_cards c on c.batch_id = l.batch_id and c.shared and c.student_id = v.user_id
    where l.batch_id = ${batchId} group by ci.name order by votes desc limit 60`)).rows as { city: string | null; votes: number; accounts: number; claims: number; pending: number }[];
  return { ...r, cities };
}
