import { NextResponse } from "next/server";
import { shareByCode, FRIEND_COOKIE, FRIEND_COOKIE_HOURS } from "@/lib/friend-share";

/**
 * usenearest.com/f/<code> — a student's "Share with a friend" link (2026-11-29). Remembers the share for a couple of
 * hours and opens the normal vote; after voting the friend scratches straight away from the same distributor's GRANTED
 * cards. A used-up or ended link just opens the vote (the friend can still vote).
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const s = await shareByCode(code);
  const res = NextResponse.redirect(new URL(s ? "/card?friend=1" : "/card?friend=ended", req.url));
  if (s) res.cookies.set(FRIEND_COOKIE, s.code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: FRIEND_COOKIE_HOURS * 3600 });
  else res.cookies.delete(FRIEND_COOKIE);
  return res;
}
