import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canSeeLive } from "@/lib/live/data";
import { liveMapData } from "@/lib/live/relay-map";
import { LiveMapGL } from "@/components/LiveMapGL";

export const metadata = { title: "Nearest LIVE — Find the Gold. Follow the Black.", description: "25 GRANTED Golden Cards, the Black Card relay, student votes, community locations and open spots for professionals — live across DFW." };
export const dynamic = "force-dynamic";

/** Nearest LIVE — a real street map (MapLibre + OpenFreeMap): Gold/Platinum relay, student votes, community locations, open spots. Owners only until Rules & Settings → live.public is on. */
/** Only Field team pages may be the "Back" target (the map opens in the same window, so phones have a way back). */
const BACKS = ["/outreach/map", "/admin/field/map", "/admin/live", "/admin", "/admin/card-locations", "/admin/black-cards", "/granted"];

/**
 * ONE address for everything (owner, 2026-12-04): usenearest.com/live. A card's tap chip opens /live?card=<code> and a
 * store's poster QR opens /live?store=<code> — the system knows which card or store from that tag and starts the claim
 * (/gc and /pk set the 24-hour cookie). Plain /live = the map (find a card, follow its journey, report a lost card).
 */
export default async function LivePage({ searchParams }: { searchParams: Promise<{ back?: string; card?: string; store?: string }> }) {
  const { back, card, store } = await searchParams;
  // GRANTED card campaign switched off (2026-12-30): LIVE is off for everyone but owners; taps and posters open the vote.
  if (!(await (await import("@/lib/relay-switch")).relayOn())) {
    const { getViewer } = await import("@/lib/viewer");
    if (card || store || !(await getViewer())?.admin) redirect("/vote");
  }
  if (card && /^[0-9a-f]{10,16}$/i.test(card)) redirect(`/gc/${card.toLowerCase()}`);
  if (store && /^[0-9a-f]{10,16}$/i.test(store)) redirect(`/pk/${store.toLowerCase()}`);
  const backTo = back && BACKS.includes(back) ? back : null;
  if (!(await canSeeLive())) notFound();
  const map = <LiveMapGL initial={await liveMapData()} />;
  if (!backTo) return map;
  return (
    <div style={{ background: "#F5F3ED" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "12px 16px 0" }}>
        <Link href={backTo} className="btn ghost sm" style={{ width: "auto", display: "inline-flex" }}>{backTo === "/admin" ? "← Back to Admin" : backTo === "/admin/live" || backTo === "/admin/card-locations" ? "← Back" : backTo === "/admin/black-cards" || backTo === "/granted" ? "← Back to Black Cards" : "← Back to Field team"}</Link>
      </div>
      {map}
    </div>
  );
}
