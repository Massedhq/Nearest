import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { GIFT_COOKIE, GIFT_COOKIE_HOURS, giftByCode, giftOpen } from "@/lib/parent-gift";

/**
 * usenearest.com/g/<code> — the QR on a NEAREST GRANTED Parent Gift Referral card. Counts the scan, remembers the gift
 * link in a short cookie and opens the normal vote (/card?gift=1); after the vote the free-service voucher is added.
 * The code is a random id — never the campaign's number or security code. Off / ended → /card?gift=ended.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const g = await giftByCode(code);
  if (!g || !g.link.active || !giftOpen(g.batch)) return NextResponse.redirect(new URL("/card?gift=ended", req.url));
  await db.execute(sql`update gift_links set opens = opens + 1 where id = ${g.link.id}`);
  const res = NextResponse.redirect(new URL("/card?gift=1", req.url));
  res.cookies.set(GIFT_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: GIFT_COOKIE_HOURS * 3600 });
  return res;
}
