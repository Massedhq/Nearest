import { NextResponse } from "next/server";
import { canSeeLive } from "@/lib/live/data";
import { liveMapData } from "@/lib/live/relay-map";

/** Nearest LIVE map data (polled every 15 s by the page). Same visibility as /live. Cities only — no people. */
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await canSeeLive())) return NextResponse.json({ error: "Not available" }, { status: 404 });
  return NextResponse.json(await liveMapData(), { headers: { "Cache-Control": "no-store" } });
}
