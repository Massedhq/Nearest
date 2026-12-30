import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, platformSettings } from "@/db";

/**
 * The GRANTED Black & Golden Card campaign on/off switch (2026-12-30, owner: "keep them both, turn it off, I'll activate
 * when needed"). OFF by default. While off: Nearest LIVE sends people to the student vote, tapping a card or a store poster
 * opens the vote, new claims and passes pause, and relay deadlines are frozen. Rewards already on accounts keep working
 * at checkout. Nothing is deleted. Turning it back on gives anyone mid-pass their full time again.
 */
export const RELAY_KEY = "granted.relay_on";
export const RELAY_PAUSED = "The GRANTED card campaign is paused right now. Any reward already on your account still works at checkout.";

export async function relayOn() {
  try {
    const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, RELAY_KEY) });
    return r?.value === true;
  } catch { return false; }
}

export async function setRelayOn(on: boolean, userId: string) {
  const was = await relayOn();
  await db.insert(platformSettings).values({ key: RELAY_KEY, value: on, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: on, updatedBy: userId, updatedAt: new Date() } });
  // Back on: everyone holding a card gets a fresh pass window (their time didn't run while it was off).
  if (on && !was) {
    await db.execute(sql`update pass_holds h set deadline_at = now() + (coalesce(c.pass_hours, 48) || ' hours')::interval
      from nearest_card_batches b join pass_campaigns c on c.id = b.pass_campaign_id
      where h.card_id = b.id and h.status = 'holding'`);
  }
  return was;
}
