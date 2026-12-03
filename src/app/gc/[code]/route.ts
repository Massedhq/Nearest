import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { PASS_COOKIE, PASS_COOKIE_HOURS, passByCode } from "@/lib/pass-cards";
import { getViewer } from "@/lib/viewer";

/**
 * usenearest.com/gc/<code> — the QR on one GRANTED Gold or Platinum card (also where a store's QR sends them).
 * Counts the scan (a scan is never a claim) and remembers the card for 24 hours, then:
 * Gold → the normal student vote (/card?gold=1) → account → verification → back to the card on Cards.
 * Platinum → professional sign-up, or Home when they already have a professional account.
 * The vote page shows PAUSED / NO LONGER ACTIVE / MAXED OUT when the card can't give a reward. Unknown → /card.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const g = await passByCode(code);
  if (!g) return NextResponse.redirect(new URL("/card", req.url));
  await db.execute(sql`update nearest_card_batches set pass_opens = pass_opens + 1 where id = ${g.card.id}`);
  let to = "/card?gold=1";
  if (g.card.purpose === "platinum") {
    const v = await getViewer().catch(() => null);
    to = v?.user?.accountType === "professional" ? "/pro/home" : "/pro/sign-up?platinum=1";
  }
  const res = NextResponse.redirect(new URL(to, req.url));
  res.cookies.set(PASS_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: PASS_COOKIE_HOURS * 3600 });
  return res;
}
