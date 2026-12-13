import "server-only";
import type Stripe from "stripe";
import { and, eq, inArray, lt, notInArray, sql } from "drizzle-orm";
import { db, bookings, credits, modelCalls, professionalProfiles } from "@/db";
import { stripe } from "./stripe";
import { getSettings } from "./settings";
import { collectDues } from "./dues";
import { useInviteReward, restoreInviteRewards } from "./student-invites";

export const bookingCode = (n: number) => `NEA-${10000 + n}`;

export async function expireStaleHolds() {
  // A payment Stripe already has (Cash App can finish late) is confirmed, never let go.
  const stale = await db.select({ id: bookings.id, status: bookings.status, stripeCheckoutId: bookings.stripeCheckoutId }).from(bookings)
    .where(and(eq(bookings.status, "pending_payment"), lt(bookings.holdExpiresAt, new Date()), sql`${bookings.stripeCheckoutId} is not null`)).limit(20);
  const keep: string[] = [];
  for (const b of stale) { const r = await syncCheckout(b); if (r.state === "paid" || r.state === "processing") keep.push(b.id); }
  await db.update(bookings).set({ status: "expired" }).where(and(eq(bookings.status, "pending_payment"), lt(bookings.holdExpiresAt, new Date()), keep.length ? notInArray(bookings.id, keep) : sql`true`));
  await restoreInviteRewards();
}

/** Confirms a booking once. Records the charge, uses up the credits, and takes a model-call spot. Safe to call repeatedly. */
export async function confirmBooking(bookingId: string, charge?: { chargeId: string; chargedCents: number; feeCents: number }) {
  const [b] = await db
    .update(bookings)
    .set({
      status: "confirmed",
      paidAt: new Date(),
      holdExpiresAt: null,
      ...(charge ? { stripeChargeId: charge.chargeId, chargedCents: charge.chargedCents, stripeFeeCents: charge.feeCents } : {}),
    })
    .where(and(eq(bookings.id, bookingId), inArray(bookings.status, ["pending_payment", "expired", "requested"])))
    .returning();
  if (!b) return null; // already confirmed
  await useInviteReward(b.id, b.inviteRewardId);
  if (b.bundleId) { try { await (await import("./bundles")).onBundleBookingConfirmed(b); } catch (e) { console.error("bundle", e); } }
  if (b.campaignEntryId) { try { await (await import("./campaign-reward")).markRewardRedeemed(b); } catch (e) { console.error("campaign reward", e); } }

  // The Nearest Card the student chose: its value becomes promotional credit first, then the rows below use it.
  if (b.cardId && b.cardCents > 0) await (await import("./nearest-cards")).creditCardForBooking(b, bookingCode(b.number));
  const used = [];
  const promo = Math.min(b.promoCents, b.creditGeneralCents); // card + promotional credit (honored by the pro)
  const ownGeneral = b.creditGeneralCents - promo; // the student's own general credit
  if (b.creditProCents) used.push({ studentId: b.studentId, proId: b.proId, amountCents: -b.creditProCents, reason: `Used on ${bookingCode(b.number)}`, bookingId: b.id, promo: false });
  if (ownGeneral) used.push({ studentId: b.studentId, proId: null, amountCents: -ownGeneral, reason: `Used on ${bookingCode(b.number)}`, bookingId: b.id, promo: false });
  if (promo) used.push({ studentId: b.studentId, proId: null, amountCents: -promo, reason: `Used on ${bookingCode(b.number)}`, bookingId: b.id, promo: true });
  if (used.length) await db.insert(credits).values(used);

  if (b.modelCallId) {
    const [spot] = await db
      .update(modelCalls)
      .set({ spotsTaken: sql`${modelCalls.spotsTaken} + 1` })
      .where(and(eq(modelCalls.id, b.modelCallId), sql`${modelCalls.spotsTaken} < ${modelCalls.spots}`))
      .returning();
    if (!spot) {
      // Someone took the last spot while this student was paying: cancel and give the full value back as general credit.
      await cancelAsProFault(b.id, "Model call filled before payment finished", undefined, false);
      return b;
    }
    if (spot.spotsTaken >= spot.spots) await db.update(modelCalls).set({ status: "full" }).where(eq(modelCalls.id, spot.id));
  }
  try { await (await import("./notify")).notifyBooked(b); } catch (e) { console.error(e); }
  return b;
}

/**
 * The student backed out of paying: give the time back and close the Stripe page.
 * Safe if they actually paid in the meantime — then the booking is confirmed instead. Returns what happened.
 */
export async function releaseHold(bookingId: string, studentId: string): Promise<"released" | "paid" | "none"> {
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, bookingId), eq(bookings.studentId, studentId), eq(bookings.status, "pending_payment")) });
  if (!b) return "none";
  const accepted = b.isRequest && Boolean(b.respondedAt);
  if (b.stripeCheckoutId) {
    try {
      await stripe().checkout.sessions.expire(b.stripeCheckoutId);
    } catch {
      // Already finished or expired. If it was paid, keep the booking.
      // Already finished or expired. If it was paid (or Stripe is still finishing a Cash App payment), keep the booking.
      const r = await syncCheckout(b);
      if (r.state === "paid" || r.state === "processing") return "paid";
    }
  }
  if (accepted) { await db.update(bookings).set({ stripeCheckoutId: null }).where(eq(bookings.id, b.id)); return "none"; } // keep the accepted booking — they can still pay
  await db.update(bookings).set({ status: "expired", holdExpiresAt: null }).where(and(eq(bookings.id, b.id), eq(bookings.status, "pending_payment")));
  await restoreInviteRewards();
  return "released";
}

/** A student has one unfinished payment at a time: starting a new booking releases their older holds. */
export async function releaseMyHolds(studentId: string) {
  const mine = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.studentId, studentId), eq(bookings.status, "pending_payment")));
  for (const m of mine) await releaseHold(m.id, studentId);
}

/** Reads a finished Checkout session and confirms its booking. */
export async function confirmFromCheckout(sessionId: string) {
  const session = await stripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.latest_charge.balance_transaction"] });
  const bookingId = session.metadata?.bookingId;
  if (session.mode !== "payment" || !bookingId) return null;
  const pi = session.payment_intent as Stripe.PaymentIntent | null;
  // Cash App Pay and other wallets can finish a moment after the page returns: a succeeded payment counts as paid.
  if (session.payment_status !== "paid" && pi?.status !== "succeeded") return null;
  const ch = pi?.latest_charge as Stripe.Charge | null;
  const bt = ch?.balance_transaction as Stripe.BalanceTransaction | null;
  return confirmBooking(bookingId, { chargeId: ch?.id ?? "", chargedCents: session.amount_total ?? 0, feeCents: bt?.fee ?? 0 });
}

/**
 * Where a booking's Stripe payment stands (2026-12-12 Cash App fix). Paying with Cash App Pay leaves the browser for
 * the Cash App and comes back later (or in a different browser), so the page can't rely on the return trip: this asks
 * Stripe directly. "paid" = confirmed now (or already); "processing" = Stripe has the payment and is finishing it —
 * never ask them to pay again; "open" = they haven't paid yet (the same Stripe page can be reopened); "none" = no
 * Stripe page or it closed unpaid.
 */
export async function syncCheckout(b: { id: string; status: string; stripeCheckoutId: string | null }): Promise<{ state: "paid" | "processing" | "open" | "none"; url?: string }> {
  if (b.status === "confirmed" || b.status === "completed") return { state: "paid" };
  if (!b.stripeCheckoutId || !["pending_payment", "expired"].includes(b.status)) return { state: "none" };
  try {
    const s = await stripe().checkout.sessions.retrieve(b.stripeCheckoutId, { expand: ["payment_intent"] });
    const pi = s.payment_intent as Stripe.PaymentIntent | null;
    if (s.payment_status === "paid" || pi?.status === "succeeded") { await confirmFromCheckout(s.id); return { state: "paid" }; }
    if (s.status === "complete" || pi?.status === "processing" || pi?.status === "requires_capture") return { state: "processing" };
    if (s.status === "open" && s.url) return { state: "open", url: s.url };
  } catch (e) { console.error("syncCheckout", e); }
  return { state: "none" };
}

const total = (b: typeof bookings.$inferSelect) => b.chargedCents + b.creditProCents + b.creditGeneralCents;
/** Promotional value on a booking (Nearest Card + promotional credit) — honored by the professional, service only. */
const promoOf = (b: typeof bookings.$inferSelect) => Math.min(b.promoCents ?? 0, b.creditGeneralCents);

/**
 * Card processing on this booking — always paid from the pro's side, never absorbed by Nearest:
 *  - the part paid by card: Stripe's actual fee on this payment (stripe_fee_cents);
 *  - the part paid with Nearest credit: that money came from an earlier card payment whose fee Stripe already kept,
 *    so its share of processing is carried over (standard card rate: 2.9%, plus 30¢ when credit pays the whole booking).
 * A free launch-campaign booking has none, and promotional value (cards, promo credit) carries none — it isn't money.
 */
const CARD_RATE = 0.029, CARD_FIXED_CENTS = 30;
export function processingFeeCents(b: typeof bookings.$inferSelect) {
  if (b.campaignEntryId) return 0;
  const creditPart = b.creditProCents + b.creditGeneralCents - promoOf(b);
  const creditFee = creditPart > 0 ? Math.round(creditPart * CARD_RATE) + (b.chargedCents === 0 ? CARD_FIXED_CENTS : 0) : 0;
  return (b.stripeFeeCents ?? 0) + creditFee;
}
/**
 * What the professional sees about a booking's money (2026-12-07, owner): never the client's total or Nearest's
 * booking fee. paid = the client's payment minus the booking fee and any promotional value the pro honors;
 * processing = the Stripe card processing fee (estimated at 2.9% + 30¢ until Stripe reports it);
 * deposit = what goes to the pro's bank. Campaign reward bookings pay their set payout.
 */
export function proMoney(b: typeof bookings.$inferSelect) {
  if (b.campaignEntryId) return { paid: b.campaignPayoutCents ?? 0, processing: 0, deposit: b.campaignPayoutCents ?? 0, estimated: false };
  const paid = Math.max(0, b.priceCents - b.inviteDiscountCents - b.serviceFeeCents - promoOf(b));
  const reported = b.stripeFeeCents != null || b.chargedCents === 0;
  const processing = reported && b.paidAt ? processingFeeCents(b)
    : (b.chargedCents > 0 || !b.paidAt ? Math.round((b.priceCents - b.inviteDiscountCents - (b.paidAt ? b.creditProCents + b.creditGeneralCents : 0)) * CARD_RATE) + CARD_FIXED_CENTS : processingFeeCents(b));
  return { paid, processing, deposit: Math.max(0, paid - processing), estimated: !(reported && b.paidAt) };
}
/** The processing fee that belongs to part of a booking (e.g. a forfeited deposit), in proportion to the whole. */
export function processingShare(b: typeof bookings.$inferSelect, amountCents: number) {
  const t = total(b);
  return t > 0 ? Math.min(amountCents, Math.round((processingFeeCents(b) * amountCents) / t)) : 0;
}

async function freeSpot(b: typeof bookings.$inferSelect) {
  if (!b.modelCallId) return;
  await db.update(modelCalls).set({ spotsTaken: sql`greatest(${modelCalls.spotsTaken} - 1, 0)`, status: "open" }).where(and(eq(modelCalls.id, b.modelCallId), inArray(modelCalls.status, ["open", "full"])));
}

/** Student cancels. 24+ hours ahead: everything back as credit. Inside 24 hours: the deposit is forfeited to the pro. No cash refunds. */
export async function cancelByStudent(bookingId: string, studentId: string) {
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, bookingId), eq(bookings.studentId, studentId)) });
  if (!b || b.status !== "confirmed" || b.startsAt.getTime() <= Date.now()) return { error: "This appointment can't be cancelled." };
  if (b.modelCallId) return { error: "Model call bookings are final — they can't be cancelled or refunded." }; // owner rule 2026-11-28
  const s = await getSettings();
  const early = b.startsAt.getTime() - Date.now() >= Number(s["cancel.cutoff_hours"]) * 3600000;
  const forfeit = early ? 0 : Math.min(b.depositCents, b.chargedCents + b.creditProCents);
  const [done] = await db.update(bookings).set({ status: "cancelled_student", cancelledAt: new Date() }).where(and(eq(bookings.id, b.id), eq(bookings.status, "confirmed"))).returning();
  if (done) await restoreInviteRewards();
  if (!done) return { error: "This appointment was already changed." };

  const back = [];
  const proPart = b.chargedCents + b.creditProCents - forfeit;
  if (proPart > 0) back.push({ studentId, proId: b.proId, amountCents: proPart, reason: `Cancelled ${bookingCode(b.number)}`, bookingId: b.id });
  // General credit comes back as it was spent: the student's own credit as general credit, promotional value (card,
  // campaign reward) as promotional credit — still honored by professionals, still no cash value.
  const promoBack = promoOf(b);
  if (b.creditGeneralCents - promoBack > 0) back.push({ studentId, proId: null, amountCents: b.creditGeneralCents - promoBack, reason: `Cancelled ${bookingCode(b.number)}`, bookingId: b.id, promo: false });
  if (promoBack > 0) back.push({ studentId, proId: null, amountCents: promoBack, reason: `Cancelled ${bookingCode(b.number)} (promotional credit)`, bookingId: b.id, promo: true });
  if (back.length) await db.insert(credits).values(back);
  await freeSpot(b);

  const proRow = forfeit > 0 ? await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, b.proId) }) : null;
  const afterFee = forfeit - processingShare(b, forfeit); // the deposit's share of card processing isn't absorbed by Nearest
  const toPro = afterFee - (await collectDues(proRow, b.id, afterFee)); // pay-from-bookings membership comes out first
  if (toPro > 0) {
    const pro = proRow;
    if (!pro?.stripeAccountId || !pro.payoutsEnabled) {
      // Pro hasn't connected payouts yet: Nearest holds the deposit and sends it once they do.
      await db.update(bookings).set({ payoutOwedCents: toPro }).where(eq(bookings.id, b.id));
    } else {
      try {
        const t = await stripe().transfers.create(
          { amount: toPro, currency: "usd", destination: pro.stripeAccountId, transfer_group: b.id, ...(b.stripeChargeId ? { source_transaction: b.stripeChargeId } : {}), metadata: { bookingId: b.id, kind: "forfeited_deposit" } },
          { idempotencyKey: `deposit-${b.id}` },
        );
        await db.update(bookings).set({ transferId: t.id }).where(eq(bookings.id, b.id));
      } catch (e) {
        console.error("Deposit transfer failed", b.id, e);
      }
    }
  }
  try { await (await import("./notify")).notifyCancelled(done, "student"); } catch (e) { console.error(e); }
  return { ok: early ? "Cancelled. The full amount is saved as credit with this professional." : "Cancelled. The deposit was forfeited; the rest is saved as credit with this professional.", credit: proPart + b.creditGeneralCents };
}

/** Pro cancels (or the booking can't happen for a pro-side reason): the whole value comes back as general Nearest credit. */
export async function cancelAsProFault(bookingId: string, reason: string, proId?: string, heldSpot = true) {
  const where = proId ? and(eq(bookings.id, bookingId), eq(bookings.proId, proId), eq(bookings.status, "confirmed")) : and(eq(bookings.id, bookingId), eq(bookings.status, "confirmed"));
  const [b] = await db.update(bookings).set({ status: "cancelled_pro", cancelledAt: new Date() }).where(where).returning();
  if (b) await restoreInviteRewards();
  if (!b) return { error: "This appointment can't be cancelled." };
  const promoBack = promoOf(b);
  if (total(b) - promoBack > 0) await db.insert(credits).values({ studentId: b.studentId, proId: null, amountCents: total(b) - promoBack, reason: `${reason} (${bookingCode(b.number)})`, bookingId: b.id });
  if (promoBack > 0) await db.insert(credits).values({ studentId: b.studentId, proId: null, promo: true, amountCents: promoBack, reason: `${reason} (${bookingCode(b.number)}, promotional credit)`, bookingId: b.id });
  if (heldSpot) await freeSpot(b); // a booking that never got a spot must not give one back
  try { await (await import("./notify")).notifyCancelled(b, "pro"); } catch (e) { console.error(e); }
  return { ok: "Cancelled. The student received the full amount as Nearest credit." };
}

/** Student releases payment after the appointment started. The pro receives the price minus Nearest's service fee and Stripe's processing fee. */
export async function releasePayment(bookingId: string, studentId: string) {
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, bookingId), eq(bookings.studentId, studentId)) });
  if (!b || b.status !== "confirmed") return { error: "This payment can't be released." };
  // Release once the pro has finished (even if they started early) or the start time has passed.
  if (!b.finishedAt && b.startsAt.getTime() > Date.now()) return { error: "You can release payment once your appointment has started." };
  const pro = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, b.proId) });
  // Launch campaign reward: the student paid $0 and Nearest pays the agreed campaign payout (no fees taken from it).
  // Nearest keeps its service fee; card processing (including on any credit used) comes out of the pro's side.
  // Promotional value (Nearest Card, promotional credit) is honored by the pro, so it isn't paid out.
  const gross = b.campaignEntryId ? b.campaignPayoutCents : Math.max(0, total(b) - promoOf(b) - b.serviceFeeCents - processingFeeCents(b));
  const amount = gross - (await collectDues(pro, b.id, gross)); // pay-from-bookings membership comes out first
  let transferId: string | null = null;
  if (amount > 0) {
    if (pro?.stripeAccountId && pro.payoutsEnabled) {
      const t = await stripe().transfers.create(
        { amount, currency: "usd", destination: pro.stripeAccountId, transfer_group: b.id, ...(!b.campaignEntryId && b.stripeChargeId && b.chargedCents === total(b) ? { source_transaction: b.stripeChargeId } : {}), metadata: { bookingId: b.id, kind: b.campaignEntryId ? "campaign_reward" : "service" } },
        { idempotencyKey: `release-${b.id}` },
      );
      transferId = t.id;
    }
  }
  // No payouts connected yet → the booking still completes; Nearest holds the money until the pro connects (payOwedToPro).
  const owed = amount > 0 && !transferId ? amount : 0;
  await db.update(bookings).set({ status: "completed", releasedAt: new Date(), transferId, payoutOwedCents: owed }).where(and(eq(bookings.id, b.id), eq(bookings.status, "confirmed")));
  return { ok: "Payment released. Thank you!" };
}


/** Sends everything Nearest has been holding for a pro, once their payout account is ready. Safe to call repeatedly. */
export async function payOwedToPro(proId: string) {
  const pro = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, proId) });
  if (!pro?.stripeAccountId || !pro.payoutsEnabled) return 0;
  const owed = await db.select().from(bookings).where(and(eq(bookings.proId, proId), sql`${bookings.payoutOwedCents} > 0`, sql`${bookings.transferId} is null`));
  let sent = 0;
  for (const b of owed) {
    try {
      const t = await stripe().transfers.create(
        { amount: b.payoutOwedCents, currency: "usd", destination: pro.stripeAccountId, transfer_group: b.id, ...(b.stripeChargeId ? { source_transaction: b.stripeChargeId } : {}), metadata: { bookingId: b.id, kind: b.status === "completed" ? "service" : "forfeited_deposit", held: "true" } },
        { idempotencyKey: `owed-${b.id}` },
      );
      await db.update(bookings).set({ transferId: t.id, payoutOwedCents: 0 }).where(eq(bookings.id, b.id));
      sent += b.payoutOwedCents;
    } catch (e) {
      console.error("Owed payout failed", b.id, e);
    }
  }
  return sent;
}
