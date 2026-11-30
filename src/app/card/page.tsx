import { asc, eq } from "drizzle-orm";
import { db, cities } from "@/db";
import { getViewer } from "@/lib/viewer";
import { VoteFlow } from "@/components/VoteFlow";
import { currentTap } from "@/lib/tap-links";
import { currentFriendShare } from "@/lib/friend-share";

export const metadata = { title: "Your city. Your choice.", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Where the QR code on every Nearest GRANTED Certificate Voucher goes (and older Nearest Cards). Since 2026-11-11 it's the
 * "YOUR CITY. YOUR CHOICE." vote — no account needed — then the voucher number + code, then account creation.
 */
export default async function CardLanding({ searchParams }: { searchParams: Promise<{ tap?: string; friend?: string }> }) {
  const viewer = await getViewer();
  // Opened from an owner's tap link (/t/<slug>): no card to type — the scratch-off comes straight after the vote.
  const sp = await searchParams;
  const tap = sp.tap === "1" ? await currentTap() : null;
  // Opened from a student's "Share with a friend" link (/f/<code>): same — vote, then scratch from that card's rewards.
  const friend = !tap && sp.friend === "1" ? await currentFriendShare() : null;
  const states = (await db.selectDistinct({ state: cities.state }).from(cities).where(eq(cities.active, true)).orderBy(asc(cities.state))).map((r) => r.state).filter(Boolean) as string[];
  return (
    <div className="scr">
      <VoteFlow states={states.length ? states : ["TX"]} signedIn={viewer?.user?.accountType === "student"} tap={tap ? { name: tap.name } : undefined}
        friend={!!friend} friendEnded={sp.friend === "ended" || (sp.friend === "1" && !friend)} />
    </div>
  );
}
