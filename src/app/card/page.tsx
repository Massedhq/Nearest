import { asc, eq } from "drizzle-orm";
import { actsAsStudent } from "@/lib/student-side";
import { db, cities } from "@/db";
import { getViewer } from "@/lib/viewer";
import { VoteFlow } from "@/components/VoteFlow";
import { currentTap } from "@/lib/tap-links";
import { currentFriendShare } from "@/lib/friend-share";
import { currentPoster } from "@/lib/placements";
import { currentGift } from "@/lib/parent-gift";
import { currentPass, PASS_MESSAGE } from "@/lib/pass-cards";
import { fillFromCookie } from "@/lib/card-tap";

export const metadata = { title: "Your city. Your choice.", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Where the QR code on every Nearest GRANTED Certificate Voucher goes (and older Nearest Cards). Since 2026-11-11 it's the
 * "YOUR CITY. YOUR CHOICE." vote — no account needed — then the voucher number + code, then account creation.
 */
export default async function CardLanding({ searchParams }: { searchParams: Promise<{ tap?: string; friend?: string; poster?: string; gift?: string; gold?: string }> }) {
  const viewer = await getViewer();
  // Opened from an owner's tap link (/t/<slug>): no card to type — the scratch-off comes straight after the vote.
  const sp = await searchParams;
  const tap = sp.tap === "1" ? await currentTap() : null;
  // Opened from a student's "Share with a friend" link (/f/<code>): same — vote, then scratch from that card's rewards.
  const friend = !tap && sp.friend === "1" ? await currentFriendShare() : null;
  // Community placement QR (/d/<code>) and Parent Gift Referral QR (/g/<code>): the reward is added after the vote, nothing to type.
  const poster = !tap && !friend && sp.poster === "1" ? await currentPoster() : null;
  const gift = !tap && !friend && !poster && sp.gift === "1" ? await currentGift() : null;
  const gold = !tap && !friend && !poster && !gift && sp.gold === "1" ? await currentPass() : null;
  const goldMsg = gold && gold.state !== "active" ? PASS_MESSAGE[gold.state] : null;
  // iPhone (2026-12-22): the card's chip link brought them here — its number and code show filled in (code as dots).
  const fill = gold && !goldMsg ? await fillFromCookie() : null;
  const states = (await db.selectDistinct({ state: cities.state }).from(cities).where(eq(cities.active, true)).orderBy(asc(cities.state))).map((r) => r.state).filter(Boolean) as string[];
  return (
    <div className="scr">
      <VoteFlow states={states.length ? states : ["TX"]} signedIn={actsAsStudent(viewer?.user)} tap={tap ? { name: tap.name } : undefined}
        friend={!!friend} friendEnded={sp.friend === "ended" || (sp.friend === "1" && !friend)}
        poster={poster ? { name: poster.name } : undefined} gift={!!gift} giftEnded={sp.gift === "ended" || (sp.gift === "1" && !gift)}
        gold={!!gold} goldMessage={goldMsg ?? undefined} cardFill={fill ? { number: fill.number, dots: fill.dots } : undefined} />
    </div>
  );
}
