import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db, nearestCardBatches } from "@/db";
import { PASS_COOKIE, passByCode } from "./pass-cards";

/**
 * NFC-assisted card entry (2026-12-22, owner). A GRANTED Black or Golden Card's chip holds its own link
 * (usenearest.com/live?card=<pass_code>). Android (Web NFC) reads that link on the existing card entry page; iPhone
 * and other phones open the link, which brings them back to the same page with the card filled in.
 *
 * The page gets the 16-digit number and a short-lived signed key — never the security code itself (it shows as dots).
 * The key names exactly one card and runs out after TOKEN_MINUTES.
 * Codes: a Golden Card has a 4-digit code, a Black Card a 3-digit code.
 */
export const TOKEN_MINUTES = 30;
export const CARD_KEEP_DAYS = 7; // how long this phone remembers a card it tapped or typed (time to sign up + verify)

const secret = () => process.env.CARD_TAP_SECRET || process.env.CO_CODE_SECRET || process.env.CLERK_SECRET_KEY || "nearest-card-tap";
const sign = (body: string) => createHmac("sha256", secret()).update(`card-tap:${body}`).digest("hex").slice(0, 32);

export function tapToken(batchId: string) {
  const body = `${batchId}.${Date.now() + TOKEN_MINUTES * 60_000}`;
  return `${body}.${sign(body)}`;
}

/** The card id a key names, or null (bad, changed or expired). */
export function readTapToken(token: string | null | undefined): string | null {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || !/^[0-9a-f-]{36}$/.test(parts[0]) || !/^\d{10,16}$/.test(parts[1])) return null;
  const body = `${parts[0]}.${parts[1]}`;
  const want = Buffer.from(sign(body)), got = Buffer.from(parts[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (Number(parts[1]) < Date.now()) return null;
  return parts[0];
}

/** The card's own code out of whatever the chip holds: the full link, a /gc/ link, or the bare code. */
export function passCodeFrom(raw: string): string | null {
  const t = String(raw ?? "").trim();
  if (/^[0-9a-f]{12}$/.test(t)) return t;
  try {
    const u = new URL(t, "https://usenearest.com");
    const q = u.searchParams.get("card");
    if (q && /^[0-9a-f]{12}$/.test(q)) return q;
    const m = u.pathname.match(/\/gc\/([0-9a-f]{12})\/?$/);
    if (m) return m[1];
  } catch { /* not a link */ }
  return null;
}

type Fill = { number: string; dots: number; token: string };

const fillOf = (card: typeof nearestCardBatches.$inferSelect): Fill | null =>
  card.sharedNumber && card.sharedCode ? { number: card.sharedNumber, dots: card.sharedCode.length, token: tapToken(card.id) } : null;

/** A tapped chip → what the entry page fills in (Black or Golden Cards only). */
export async function fillFromPassCode(passCode: string): Promise<Fill | null> {
  const g = await passByCode(passCode);
  if (!g || g.card.purpose !== "gold") return null;
  return fillOf(g.card);
}

/** The card this phone already tapped (iPhone: the chip's link set the cookie) → filled in on the page. */
export async function fillFromCookie(): Promise<Fill | null> {
  return fillFromPassCode((await cookies()).get(PASS_COOKIE)?.value ?? "");
}

/** A Black or Golden Card from the entry page: the signed key from a tap, or the number + code typed by hand. */
export async function relayCardFromEntry(f: { number: string; code: string; token?: string | null }) {
  const id = readTapToken(f.token);
  if (id) {
    const card = (await db.select().from(nearestCardBatches).where(eq(nearestCardBatches.id, id)).limit(1))[0];
    return card && card.purpose === "gold" && !card.draft ? card : null;
  }
  if (f.number.length !== 16 || !/^\d{3,4}$/.test(f.code)) return null;
  const card = (await db.select().from(nearestCardBatches)
    .where(and(eq(nearestCardBatches.sharedNumber, f.number), eq(nearestCardBatches.sharedCode, f.code), eq(nearestCardBatches.purpose, "gold"))).limit(1))[0];
  return card && !card.draft ? card : null;
}

/** This phone remembers the card (same cookie the chip's link sets), so Cards shows "Activate my card". */
export async function rememberCard(card: typeof nearestCardBatches.$inferSelect) {
  if (!card.passCode) return;
  (await cookies()).set(PASS_COOKIE, card.passCode, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: CARD_KEEP_DAYS * 86400 });
}
