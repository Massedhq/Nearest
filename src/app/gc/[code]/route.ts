import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { PASS_COOKIE, PASS_COOKIE_HOURS, passByCode } from "@/lib/pass-cards";

/**
 * usenearest.com/gc/<code> — the QR on one GRANTED Gold pass-along card. Counts the scan (a scan is never a claim),
 * remembers the card in a short cookie and opens the normal vote (/card?gold=1). The vote page shows PAUSED / NO LONGER
 * ACTIVE / MAXED OUT when the card can't give a reward; the student can still vote and sign up. Unknown → /card.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const g = await passByCode(code);
  if (!g) return NextResponse.redirect(new URL("/card", req.url));
  await db.execute(sql`update nearest_card_batches set pass_opens = pass_opens + 1 where id = ${g.card.id}`);
  // Platinum (professionals): straight to professional sign-up — the claim happens on their account with the pass code.
  if (g.card.purpose === "platinum") return NextResponse.redirect(new URL("/pro/sign-up?platinum=1", req.url));
  const res = NextResponse.redirect(new URL("/card?gold=1", req.url));
  res.cookies.set(PASS_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: PASS_COOKIE_HOURS * 3600 });
  return res;
}
