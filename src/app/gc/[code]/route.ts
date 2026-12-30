import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { PASS_COOKIE, PASS_COOKIE_HOURS, passByCode } from "@/lib/pass-cards";

/**
 * usenearest.com/gc/<code> — a GRANTED Black Card's tap link (also where a store's QR sends them; usenearest.com/live?card=
 * forwards here). Counts the scan (a scan is never a claim) and remembers the card for 24 hours, then the normal student
 * vote (/card?gold=1) → account → verification → back to the card on Cards. The vote page shows PAUSED / NO LONGER
 * ACTIVE / MAXED OUT when the card can't give a reward. Unknown → /card. Platinum was removed from the campaign
 * (2026-12-05): an old Platinum card just opens Nearest LIVE.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Campaign switched off (2026-12-30): a tapped card opens the student vote instead.
  if (!(await (await import("@/lib/relay-switch")).relayOn())) return NextResponse.redirect(new URL("/vote", req.url));
  const g = await passByCode(code);
  if (!g) return NextResponse.redirect(new URL("/card", req.url));
  if (g.card.purpose === "platinum") return NextResponse.redirect(new URL("/live", req.url));
  await db.execute(sql`update nearest_card_batches set pass_opens = pass_opens + 1 where id = ${g.card.id}`);
  const res = NextResponse.redirect(new URL("/card?gold=1", req.url));
  res.cookies.set(PASS_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: PASS_COOKIE_HOURS * 3600 });
  return res;
}
