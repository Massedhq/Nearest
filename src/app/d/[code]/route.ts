import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { POSTER_COOKIE, POSTER_COOKIE_HOURS } from "@/lib/placements";

/**
 * usenearest.com/d/<code> — the QR on one community placement (poster, counter card, flyer). Counts the scan, remembers
 * the location in a short cookie and opens the normal vote (/card?poster=1). After the vote the student's GRANTED
 * discount comes from that distributor's poster campaign — nothing to type (src/lib/placements.ts). A removed placement
 * still opens the vote, with no reward.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9a-f]{10}$/.test(code)) return NextResponse.redirect(new URL("/card", req.url));
  const r = await db.execute(sql`update marketing_dropoffs set opens = opens + 1 where qr_code = ${code} and status <> 'removed' returning id`);
  if (!r.rows.length) return NextResponse.redirect(new URL("/card", req.url));
  const res = NextResponse.redirect(new URL("/card?poster=1", req.url));
  res.cookies.set(POSTER_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: POSTER_COOKIE_HOURS * 3600 });
  return res;
}
