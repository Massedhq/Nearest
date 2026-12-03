import Link from "next/link";
import { notFound } from "next/navigation";
import { canSeeLive } from "@/lib/live/data";
import { liveMapData } from "@/lib/live/relay-map";
import { LiveMapGL } from "@/components/LiveMapGL";

export const metadata = { title: "Nearest LIVE — Find the Gold", description: "Follow the Nearest GRANTED Gold Cards across Texas and see where students are voting for student prices." };
export const dynamic = "force-dynamic";

/** Nearest LIVE — a real street map (MapLibre + OpenFreeMap): Gold/Platinum relay, student votes, community locations, open spots. Owners only until Rules & Settings → live.public is on. */
/** Only Field team pages may be the "Back" target (the map opens in the same window, so phones have a way back). */
const BACKS = ["/outreach/map", "/admin/field/map", "/admin/live", "/admin"];

export default async function LivePage({ searchParams }: { searchParams: Promise<{ back?: string }> }) {
  const { back } = await searchParams;
  const backTo = back && BACKS.includes(back) ? back : null;
  if (!(await canSeeLive())) notFound();
  const map = <LiveMapGL initial={await liveMapData()} />;
  if (!backTo) return map;
  return (
    <div style={{ background: "#F6F4F0" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "12px 16px 0" }}>
        <Link href={backTo} className="btn ghost sm" style={{ width: "auto", display: "inline-flex" }}>{backTo === "/admin" ? "← Back to Admin" : backTo === "/admin/live" ? "← Back" : "← Back to Field team"}</Link>
      </div>
      {map}
    </div>
  );
}
