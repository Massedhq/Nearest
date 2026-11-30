import "server-only";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db, studentVotes, rewardSpins } from "@/db";
import { getSettings } from "@/lib/settings";
import { voteSession } from "@/lib/vouchers";
import { SITE_URL } from "@/lib/public/site";

/**
 * Share with a friend (2026-11-29, owner). After a student scratches a printed GRANTED card (or a tap), the thank-you
 * screen gives her a link — usenearest.com/f/<code> — to copy and send to friends. A friend who opens it votes and goes
 * straight to the scratch-off (no number or code to type); her reward comes from the SAME distributor's GRANTED cards,
 * and her vote is saved with shared_by_vote_id = the card holder's vote. Each card holder can bring in up to
 * vouchers.friend_shares friends (Rules & Settings → GRANTED vouchers, 3 to start). Friends can't share again, so one
 * card reaches at most 1 + that many students. Same rules as any scratch-off: one GRANTED reward per student.
 */
export const FRIEND_COOKIE = "nearest_friend_card";
export const FRIEND_COOKIE_HOURS = 2;

export async function friendLimit() {
  return Math.max(0, Number((await getSettings())["vouchers.friend_shares"] ?? 3) || 0);
}

/** How many friends this card holder's link has brought to a scratch-off so far. */
export async function friendsUsed(voteId: string) {
  const r = (await db.execute(sql`select count(*)::int as n from reward_spins rs join student_votes v on v.id = rs.vote_id
    where v.shared_by_vote_id = ${voteId} and rs.channel = 'physical'`)).rows[0] as { n: number };
  return r.n;
}

/** The share link for THIS browser's scratch-off, when it can share: a printed-card or tap reward still held or added. */
export async function myShareLink(): Promise<{ url: string; left: number; limit: number } | null> {
  const sid = await voteSession(false);
  if (!sid) return null;
  const v = (await db.select().from(studentVotes).where(eq(studentVotes.sessionId, sid)).limit(1))[0];
  if (!v || v.sharedByVoteId || (v.channel !== "physical" && v.channel !== "tap")) return null;
  const s = (await db.select().from(rewardSpins).where(eq(rewardSpins.voteId, v.id)).limit(1))[0];
  if (!s || s.channel !== "physical" || (s.status !== "held" && s.status !== "assigned")) return null;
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
  return { url: `${SITE_URL}/f/${code}`, left: Math.max(0, limit - (await friendsUsed(v.id))), limit };
}

/** A share code → the card holder's vote and their distributor's pool, while it still has friend spots and rewards. */
export async function shareByCode(raw: string) {
  const code = String(raw ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  if (!code) return null;
  const v = (await db.select().from(studentVotes).where(eq(studentVotes.shareCode, code)).limit(1))[0];
  if (!v?.pendingBatchId) return null;
  const pool = (await db.execute(sql`select 1 from nearest_card_batches f join nearest_card_batches o
      on o.shared_number = f.shared_number and o.shared_code = f.shared_code
    where f.id = ${v.pendingBatchId} and o.scratch and not o.draft and o.status = 'active' and o.valid_thru >= now() and o.claimed < o.count limit 1`)).rows.length;
  if (!pool) return null;
  if ((await friendsUsed(v.id)) >= (await friendLimit())) return null;
  return { code, voteId: v.id, sessionId: v.sessionId, batchId: v.pendingBatchId };
}

/** The share link this browser came from (cookie), if it still works. */
export async function currentFriendShare() {
  const code = (await cookies()).get(FRIEND_COOKIE)?.value ?? "";
  return code ? shareByCode(code) : null;
}
