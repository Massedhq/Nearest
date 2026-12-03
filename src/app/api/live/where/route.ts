import { NextResponse } from "next/server";
import { cityPoint } from "@/lib/live/city-coords";
import { lookupZip } from "@/lib/places";

/** Map search: a Texas city name or a 5-digit ZIP → [lng, lat]. Public (the map is). */
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (/^\d{5}$/.test(q)) {
    const z = await lookupZip(q);
    if ("error" in z) return NextResponse.json({ error: z.error }, { status: 404 });
    return NextResponse.json({ name: `${z.city}, ${z.state} ${q}`, point: [z.lng, z.lat], zoom: 12 });
  }
  const name = q.replace(/,?\s*(tx|texas)$/i, "").trim();
  const p = cityPoint(name);
  if (!p) return NextResponse.json({ error: "We couldn't find that city in Texas." }, { status: 404 });
  return NextResponse.json({ name: `${name}, TX`, point: p, zoom: 11.5 });
}
