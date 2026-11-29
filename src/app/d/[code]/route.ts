import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dropoffVoteUrl } from "@/lib/field-spots";

/**
 * usenearest.com/d/<code> — the QR on one marketing drop-off (poster, flyer, card, counter display). Counts the scan and
 * opens the vote page tagged with that drop-off, so the votes it brings in show on Marketing drop-offs.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9a-f]{10}$/.test(code)) return NextResponse.redirect(new URL("/vote", req.url));
  const r = await db.execute(sql`update marketing_dropoffs set opens = opens + 1 where qr_code = ${code} and status <> 'removed' returning id`);
  return NextResponse.redirect(new URL(r.rows.length ? dropoffVoteUrl(code) : "/vote", req.url));
}
