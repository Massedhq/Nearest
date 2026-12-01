import "server-only";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db, studentVotes, rewardSpins, nearestCardBatches } from "@/db";
import { getSettings } from "@/lib/settings";
import { voteSession } from "@/lib/vouchers";
import { SITE_URL } from "@/lib/public/site";

/**
 * Share with a friend (2026-11-29, owner). A student who types in the 16-digit number + code from a PRINTED GRANTED card
 * or voucher certificate (or opens a tap link) gets a link — usenearest.com/f/<code> — to copy and send to friends.
 *   - Scratch-off card: the friend votes and goes straight to the scratch-off, drawing from the SAME distributor's cards.
 *   - Voucher certificate (3-digit discount / 4-digit free code): the friend votes and gets that SAME voucher accepted
 *     (activated now if signed in, else linked when they register) — no number or code to type.
 * The friend's vote is saved with shared_by_vote_id = the card holder's vote. Each card holder can bring in up to
 * vouchers.friend_shares friends (Rules & Settings → GRANTED vouchers, 3 to start; 0 = off). Friends can't share again.
 * Never the online wheel. Same rules as always: one GRANTED reward per student, voucher inventory checked when activated.
 */
export const FRIEND_COOKIE = "nearest_friend_card";
export const FRIEND_COOKIE_HOURS = 2;

export type ShareLink = { url: string; left: number; limit: number; kind: "scratch" | "voucher" };
type Batch = typeof nearestCardBatches.$inferSelect;

export async function friendLimit() {
  return Math.max(0, Number((await getSettings())["vouchers.friend_shares"] ?? 3) || 0);
}

/** A printed card / certificate batch that can be shared (never the online wheel's digital batches). */
// Poster discounts and Parent Gift vouchers (purpose set) are never shared with friends.
const printed = (b: Batch | undefined | null): b is Batch => !!b && !!b.sharedNumber && b.channel !== "digital" && !b.draft && !b.purpose;

/**
 * How many friends this card holder's link has used. Scratch-off: friends who scratched.
 * Voucher certificate: every friend who voted through the link.
 */
export async function friendsUsed(voteId: string, scratch: boolean) {
  const r = (await db.execute(scratch
    ? sql`select count(*)::int as n from reward_spins rs join student_votes v on v.id = rs.vote_id where v.shared_by_vote_id = ${voteId} and rs.channel = 'physical'`
    : sql`select count(*)::int as n from student_votes v where v.shared_by_vote_id = ${voteId}`)).rows[0] as { n: number };
  return r.n;
}

/** The card/voucher this vote can share, if any. */
async function shareableBatch(v: typeof studentVotes.$inferSelect, userId?: string | null): Promise<Batch | null> {
  if (v.sharedByVoteId || v.channel === "online" || v.channel === "friend" || v.channel === "poster" || v.channel === "gift" || v.channel === "gold") return null;
  const byId = async (id: string | null | undefined) => (id ? (await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.id, id)).limit(1))[0] : undefined);
  // Scratch-off (printed card or tap): only once a reward is revealed and still held or added.
  const s = (await db.select().from(rewardSpins).where(eq(rewardSpins.voteId, v.id)).limit(1))[0];
  if (s && s.channel === "physical") {
    if (s.status !== "held" && s.status !== "assigned") return null;
    const b = (await byId(v.shareBatchId)) ?? (await byId(v.pendingBatchId)) ?? (await byId(s.batchId));
    return printed(b) ? b : null;
  }
  // Voucher certificate typed in on /card (pending until sign-up) — or already on the account.
  for (const id of [v.shareBatchId, v.pendingBatchId]) {
    const b = await byId(id);
    if (printed(b) && !b.scratch) return b;
  }
  const owner = v.userId ?? userId;
  if (owner) {
    const r = (await db.execute(sql`select b.id from nearest_cards c join nearest_card_batches b on b.id = c.batch_id
      where c.shared and c.student_id = ${owner} and b.shared_number is not null and not b.scratch and b.channel <> 'digital' and b.purpose is null
      order by c.activated_at limit 1`)).rows[0] as { id: string } | undefined;
    const b = await byId(r?.id);
    if (printed(b)) return b;
  }
  return null;
}

/**
 * The share link for a printed card or voucher certificate. Looks at THIS browser's vote, else (signed in, e.g. on
 * My cards from another phone) the student's linked vote.
 */
export async function myShareLink(userId?: string | null): Promise<ShareLink | null> {
  const sid = await voteSession(false);
  let v = sid ? (await db.select().from(studentVotes).where(eq(studentVotes.sessionId, sid)).limit(1))[0] : undefined;
  if ((!v || v.channel === "online") && userId) v = (await db.select().from(studentVotes).where(eq(studentVotes.userId, userId)).limit(1))[0];
  if (!v) return null;
  const batch = await shareableBatch(v, userId);
  if (!batch) return null;
  const limit = await friendLimit();
  if (!limit) return null;
  let code = v.shareCode;
  for (let i = 0; !code && i < 5; i++) {
    const c = randomBytes(6).toString("base64url").replace(/[-_]/g, "x").slice(0, 8);
    const r = await db.execute(sql`update student_votes set share_code = ${c} where id = ${v.id} and share_code is null
      and not exists (select 1 from student_votes o where o.share_code = ${c}) returning share_code`);
    code = (r.rows[0] as { share_code: string } | undefined)?.share_code
      ?? (await db.select({ c: studentVotes.shareCode }).from(studentVotes).where(eq(studentVotes.id, v.id)))[0]?.c ?? null;
  }
  if (!code) return null;
  if (v.shareBatchId !== batch.id) await db.update(studentVotes).set({ shareBatchId: batch.id }).where(eq(studentVotes.id, v.id));
  return { url: `${SITE_URL}/f/${code}`, left: Math.max(0, limit - (await friendsUsed(v.id, batch.scratch))), limit, kind: batch.scratch ? "scratch" : "voucher" };
}

/** A share code → the card holder's vote and their card/voucher, while it still has friend spots and rewards left. */
export async function shareByCode(raw: string) {
  const code = String(raw ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  if (!code) return null;
  const v = (await db.select().from(studentVotes).where(eq(studentVotes.shareCode, code)).limit(1))[0];
  const batchId = v?.shareBatchId ?? v?.pendingBatchId;
  if (!v || !batchId) return null;
  const b = (await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.id, batchId)).limit(1))[0];
  if (!printed(b)) return null;
  const open = b.scratch
    ? (await db.execute(sql`select 1 from nearest_card_batches o where o.shared_number = ${b.sharedNumber} and o.shared_code = ${b.sharedCode}
        and o.scratch and not o.draft and o.status = 'active' and o.valid_thru >= now() and o.claimed < o.count limit 1`)).rows.length > 0
    : b.status === "active" && b.validThru.getTime() >= Date.now() && b.claimed < b.count;
  if (!open) return null;
  if ((await friendsUsed(v.id, b.scratch)) >= (await friendLimit())) return null;
  return { code, voteId: v.id, sessionId: v.sessionId, batchId: b.id, scratch: b.scratch };
}

/** The share link this browser came from (cookie), if it still works. */
export async function currentFriendShare() {
  const code = (await cookies()).get(FRIEND_COOKIE)?.value ?? "";
  return code ? shareByCode(code) : null;
}
