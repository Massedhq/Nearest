import "server-only";
import type Stripe from "stripe";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, growthPartners, growthCommissions, growthPayouts, growthReferrals } from "@/db";
import { getRules, notifyPartner, HOLDS_SPOT, type Partner } from "./core";
import { usd, type Rules } from "./rules";

const DAY = 86_400_000;
const TZ = "America/Chicago";
const ymd = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const monthKey = (d = new Date()) => ymd(d).slice(0, 7);
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + n); return x; };

type Row = Record<string, unknown>;
const rows = async <T = Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

/** The whole commission cycle. Safe to run as often as the cron likes — every step is idempotent. */
export async function runGrowth(now = new Date()) {
  const rules = await getRules();
  const accrued = await accrue(rules, now);
  const matured = await mature(now);
  const reversed = await reverseStale(now);
  const scheduled = await schedulePayouts(rules, now);
  const statements = await sendStatements(now);
  const ending = await endingReminders(now);
  const eligible = await eligibilityNotices(rules, now);
  const activated = await activationNotices(now);
  return { accrued, matured, reversed, scheduled, statements, ending, eligible, activated };
}

/** One commission per booking per side, from Nearest's booking fee, for completed paid bookings inside the earning period. */
export async function accrue(rules: Rules, now = new Date()) {
  const todo = await rows<{ booking_id: string; number: number; released_at: string; fee: number; student_id: string; pro_id: string; side: "pro" | "customer"; referral_id: string; partner_id: string; rate: number; first_paid_at: string | null; ends_at: string | null }>(sql`
    select b.id as booking_id, b.number::int as number, b.released_at, b.service_fee_cents as fee, b.student_id, b.pro_id,
      r.side, r.id as referral_id, r.partner_id, r.rate_cents as rate, r.first_paid_at, r.ends_at
    from bookings b
    join growth_referrals r on r.status = 'active' and ((r.side = 'pro' and r.user_id = b.pro_id) or (r.side = 'customer' and r.user_id = b.student_id))
    where b.status = 'completed' and b.released_at is not null and b.service_fee_cents > 0 and b.campaign_entry_id is null
      and b.released_at >= r.created_at
      and not exists (select 1 from growth_commissions c where c.booking_id = b.id and c.side = r.side and c.kind = 'commission')
    order by b.released_at asc limit 500`);
  let n = 0;
  for (const t of todo) {
    const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, t.partner_id) });
    if (!p) continue;
    const released = new Date(t.released_at);
    const skip = async (reason: string) => {
      await db.insert(growthCommissions).values({ partnerId: p.id, referralId: t.referral_id, bookingId: t.booking_id, bookingNumber: t.number, kind: "commission", side: t.side, amountCents: 0, rateCents: t.rate, feeCents: t.fee, earnedAt: released, availableAt: released, status: "reversed", reason, reversedAt: now }).onConflictDoNothing();
    };
    if (p.userId === t.student_id || p.userId === t.pro_id) { await skip("Self-referral"); continue; }
    if (p.status === "terminated" && (p.forfeitUnpaid || !p.terminatedAt || released >= p.terminatedAt)) { await skip("Partnership ended"); continue; }
    if (!["active", "suspended", "terminated"].includes(p.status)) { await skip("Partner not active"); continue; }
    // The 36 months start at the referral's first qualifying booking.
    let ends = t.ends_at ? new Date(t.ends_at) : null;
    if (!t.first_paid_at) {
      const [r] = await db.update(growthReferrals).set({ firstPaidAt: released, endsAt: addMonths(released, rules.months) })
        .where(and(eq(growthReferrals.id, t.referral_id), isNull(growthReferrals.firstPaidAt))).returning();
      ends = r?.endsAt ?? (await db.query.growthReferrals.findFirst({ where: eq(growthReferrals.id, t.referral_id) }))?.endsAt ?? null;
    }
    if (ends && released > ends) { await skip("Outside the earning period"); continue; }
    // Both sides together never exceed the booking fee.
    const [{ other }] = await rows<{ other: number }>(sql`select coalesce(sum(amount_cents),0)::int as other from growth_commissions where booking_id = ${t.booking_id} and kind = 'commission' and side <> ${t.side} and status <> 'reversed'`);
    const amount = Math.max(0, Math.min(t.rate, t.fee - other));
    if (amount <= 0) { await skip("Booking fee already used"); continue; }
    const availableAt = new Date(released.getTime() + rules.holdDays * DAY);
    const [row] = await db.insert(growthCommissions).values({
      partnerId: p.id, referralId: t.referral_id, bookingId: t.booking_id, bookingNumber: t.number, kind: "commission", side: t.side,
      amountCents: amount, rateCents: t.rate, feeCents: t.fee, earnedAt: released, availableAt,
      status: p.status === "suspended" ? "held" : availableAt <= now ? "available" : "pending",
    }).onConflictDoNothing().returning({ id: growthCommissions.id });
    if (row) {
      n++;
      await notifyPartner(p, { ref: "first-commission", title: "You earned your first commission", body: `${usd(amount)} from a completed booking. It becomes available for payout after ${rules.holdDays} days.`, href: "/growth/dashboard?tab=earnings" });
    }
  }
  return n;
}

export async function mature(now = new Date()) {
  const r = await db.execute(sql`update growth_commissions c set status = 'available'
    from bookings b where b.id = c.booking_id and c.kind = 'commission' and c.status = 'pending' and c.available_at <= ${now} and b.status = 'completed'`);
  return r.rowCount ?? 0;
}

/** A booking that is no longer completed (cancelled, refunded, no-show after review…) takes its commissions back. */
export async function reverseStale(now = new Date()) {
  const a = await db.execute(sql`update growth_commissions c set status = 'reversed', reversed_at = ${now}, reason = coalesce(c.reason, 'Booking no longer completed')
    from bookings b where b.id = c.booking_id and c.kind = 'commission' and c.status in ('pending','available','held') and c.payout_id is null and b.status <> 'completed'`);
  const paid = await rows<{ id: string }>(sql`select c.id from growth_commissions c join bookings b on b.id = c.booking_id
    where c.kind = 'commission' and c.status = 'paid' and b.status <> 'completed'`);
  for (const p of paid) await takeBackPaid(p.id, "Booking no longer completed", now);
  return (a.rowCount ?? 0) + paid.length;
}

/** A paid commission that turns out ineligible: a negative line comes off the partner's next payout. */
async function takeBackPaid(commissionId: string, reason: string, now: Date) {
  const c = await db.query.growthCommissions.findFirst({ where: eq(growthCommissions.id, commissionId) });
  if (!c || c.status !== "paid") return;
  await db.insert(growthCommissions).values({
    partnerId: c.partnerId, referralId: c.referralId, bookingId: c.bookingId, bookingNumber: c.bookingNumber, kind: "reversal", side: c.side,
    amountCents: -c.amountCents, rateCents: c.rateCents, feeCents: c.feeCents, earnedAt: now, availableAt: now, status: "available", reason,
  }).onConflictDoNothing();
}

/** Refund or dispute on a booking's charge (Stripe webhook): every commission on that booking is reversed, and none can be earned later. */
export async function reverseForCharge(chargeId: string, reason: string) {
  const b = (await rows<{ id: string; number: number; student_id: string; pro_id: string; fee: number }>(sql`select id, number::int as number, student_id, pro_id, service_fee_cents as fee from bookings where stripe_charge_id = ${chargeId} limit 1`))[0];
  if (!b) return 0;
  return reverseBooking(b.id, reason);
}

export async function reverseBooking(bookingId: string, reason: string, now = new Date()) {
  const b = (await rows<{ id: string; number: number; student_id: string; pro_id: string; fee: number }>(sql`select id, number::int as number, student_id, pro_id, service_fee_cents as fee from bookings where id = ${bookingId}`))[0];
  if (!b) return 0;
  await db.execute(sql`update growth_commissions set status = 'reversed', reversed_at = ${now}, reason = ${reason}
    where booking_id = ${b.id} and kind = 'commission' and status in ('pending','available','held') and payout_id is null`);
  const paid = await rows<{ id: string }>(sql`select id from growth_commissions where booking_id = ${b.id} and kind = 'commission' and status = 'paid'`);
  for (const p of paid) await takeBackPaid(p.id, reason, now);
  // Block future commissions on this booking for any referred side that hasn't earned yet.
  const refs = await db.select().from(growthReferrals).where(inArray(growthReferrals.userId, [b.student_id, b.pro_id]));
  for (const r of refs) {
    if ((r.side === "pro" && r.userId !== b.pro_id) || (r.side === "customer" && r.userId !== b.student_id)) continue;
    await db.insert(growthCommissions).values({ partnerId: r.partnerId, referralId: r.id, bookingId: b.id, bookingNumber: b.number, kind: "commission", side: r.side, amountCents: 0, rateCents: r.rateCents, feeCents: b.fee, earnedAt: now, availableAt: now, status: "reversed", reason, reversedAt: now }).onConflictDoNothing();
  }
  return paid.length;
}

// ─── Balances & stats ───

export async function balances(partnerId: string) {
  const [b] = await rows<{ pending: number; available: number; held: number; paid: number; lifetime: number; month: number; locked: number }>(sql`
    select
      coalesce(sum(amount_cents) filter (where status = 'pending'),0)::int as pending,
      coalesce(sum(amount_cents) filter (where status = 'available'),0)::int as available,
      coalesce(sum(amount_cents) filter (where status = 'held'),0)::int as held,
      coalesce(sum(amount_cents) filter (where status = 'paid'),0)::int as paid,
      coalesce(sum(amount_cents) filter (where status <> 'reversed'),0)::int as lifetime,
      coalesce(sum(amount_cents) filter (where status <> 'reversed' and to_char(earned_at at time zone ${TZ}, 'YYYY-MM') = ${monthKey()}),0)::int as month,
      coalesce(sum(amount_cents) filter (where status = 'available' and payout_id is not null),0)::int as locked
    from growth_commissions where partner_id = ${partnerId}`);
  return b;
}

export type RefRow = { id: string; side: string; account_kind: string; created_at: string; first_paid_at: string | null; ends_at: string | null; status: string; verified: boolean; activated: boolean; bookings: number; earned: number };

/** Every referral with its verification state — counts only; never the person's name or contact details. */
export async function referralRows(partnerId: string) {
  return rows<RefRow>(sql`
    select r.id, r.side, r.account_kind, r.created_at, r.first_paid_at, r.ends_at, r.status,
      case when r.side = 'pro' then coalesce(pp.identity_status = 'verified' and pp.review_status = 'approved', false)
           when r.account_kind = 'student' then coalesce(sp.verification_status = 'verified', false)
           else u.email_verified_at is not null end as verified,
      case when r.side = 'pro' then coalesce(pp.searchable and pp.review_status = 'approved', false) else false end as activated,
      (select count(*)::int from growth_commissions c where c.referral_id = r.id and c.kind = 'commission' and c.amount_cents > 0 and c.status <> 'reversed') as bookings,
      (select coalesce(sum(c.amount_cents),0)::int from growth_commissions c where c.referral_id = r.id and c.status <> 'reversed') as earned
    from growth_referrals r
    join users u on u.id = r.user_id
    left join professional_profiles pp on pp.user_id = r.user_id
    left join student_profiles sp on sp.user_id = r.user_id
    where r.partner_id = ${partnerId}`);
}

export function networkStats(refs: RefRow[], now = new Date()) {
  const side = (s: string) => refs.filter((r) => r.side === s && r.status === "active");
  const pros = side("pro"), cust = side("customer");
  const sum = (a: RefRow[], f: (r: RefRow) => number) => a.reduce((x, r) => x + f(r), 0);
  const live = (a: RefRow[]) => a.filter((r) => r.first_paid_at && r.ends_at && new Date(r.ends_at) > now);
  return {
    pro: { total: pros.length, verified: pros.filter((r) => r.verified).length, activated: pros.filter((r) => r.activated).length, booked: pros.filter((r) => r.first_paid_at).length, bookings: sum(pros, (r) => r.bookings), earned: sum(pros, (r) => r.earned), earning: live(pros).length, notStarted: pros.filter((r) => !r.first_paid_at).length },
    customer: { total: cust.length, students: cust.filter((r) => r.account_kind === "student").length, publicCustomers: cust.filter((r) => r.account_kind === "customer").length, verified: cust.filter((r) => r.verified).length, booked: cust.filter((r) => r.first_paid_at).length, bookings: sum(cust, (r) => r.bookings), earned: sum(cust, (r) => r.earned), earning: live(cust).length, notStarted: cust.filter((r) => !r.first_paid_at).length },
    nextEnding: live([...pros, ...cust]).map((r) => new Date(r.ends_at!)).sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
  };
}

/** Month by month (Central): referrals made that month that are now verified, and how many of those have booked. */
export function monthly(refs: RefRow[], months = 12, now = new Date()) {
  const out: { month: string; verified: number; booked: number; total: number }[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(now); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - i);
    const m = monthKey(d);
    const inM = refs.filter((r) => r.status === "active" && monthKey(new Date(r.created_at)) === m);
    out.push({ month: m, total: inM.length, verified: inM.filter((r) => r.verified).length, booked: inM.filter((r) => r.verified && r.first_paid_at).length });
  }
  return out;
}

export function completedMonths(since: Date | null, now = new Date()) {
  if (!since) return 0;
  let m = (now.getUTCFullYear() - since.getUTCFullYear()) * 12 + (now.getUTCMonth() - since.getUTCMonth());
  if (now.getUTCDate() < since.getUTCDate()) m--;
  return Math.max(0, m);
}

/** Promotion check for the next level: partnership months + N consecutive finished months meeting both numbers. */
export function eligibility(p: Pick<Partner, "level" | "activatedAt">, refs: RefRow[], rules: Rules, now = new Date()) {
  if (p.level >= 3) return { next: null as number | null, eligible: false, remaining: [] as string[], streak: 0, monthsDone: completedMonths(p.activatedAt, now), need: null as Rules["promo"][2] | null };
  const next = (p.level + 1) as 2 | 3;
  const need = rules.promo[next];
  const months = monthly(refs, need.streak + 1, now).slice(1); // finished months only (skip this month)
  let streak = 0;
  for (const m of months) { if (m.verified >= need.verified && m.booked >= need.booked) streak++; else break; }
  const monthsDone = completedMonths(p.activatedAt, now);
  const remaining: string[] = [];
  if (monthsDone < need.minMonths) remaining.push(`${need.minMonths - monthsDone} more month${need.minMonths - monthsDone === 1 ? "" : "s"} as a partner`);
  if (streak < need.streak) remaining.push(`${need.streak - streak} more month${need.streak - streak === 1 ? "" : "s"} in a row with ${need.verified} verified referrals (${need.booked} who booked)`);
  return { next, eligible: remaining.length === 0, remaining, streak, monthsDone, need };
}

// ─── Payouts ───

/** On the payout day: one scheduled payout per partner whose available balance meets the minimum. The main owner approves it. */
export async function schedulePayouts(rules: Rules, now = new Date()) {
  if (!rules.payoutsOn) return 0;
  const today = ymd(now);
  if (Number(today.slice(8, 10)) < rules.payoutDay) return 0;
  const period = today.slice(0, 7);
  const due = await rows<{ partner_id: string; amt: number }>(sql`
    select c.partner_id, sum(c.amount_cents)::int as amt from growth_commissions c join growth_partners p on p.id = c.partner_id
    where c.status = 'available' and c.payout_id is null and p.status = 'active' and p.payouts_enabled
      and not exists (select 1 from growth_payouts x where x.partner_id = c.partner_id and x.period = ${period})
    group by c.partner_id having sum(c.amount_cents) >= ${rules.minPayoutCents}`);
  let n = 0;
  for (const d of due) {
    const [po] = await db.insert(growthPayouts).values({ partnerId: d.partner_id, period, amountCents: 0 }).onConflictDoNothing().returning();
    if (!po) continue;
    await db.execute(sql`update growth_commissions set payout_id = ${po.id} where partner_id = ${d.partner_id} and status = 'available' and payout_id is null`);
    const [{ amt }] = await rows<{ amt: number }>(sql`select coalesce(sum(amount_cents),0)::int as amt from growth_commissions where payout_id = ${po.id}`);
    if (amt < rules.minPayoutCents) { await detach(po.id); await db.delete(growthPayouts).where(eq(growthPayouts.id, po.id)); continue; }
    await db.update(growthPayouts).set({ amountCents: amt }).where(eq(growthPayouts.id, po.id));
    const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, d.partner_id) });
    if (p) await notifyPartner(p, { ref: `payout-scheduled:${po.id}`, title: `Your ${usd(amt)} payout is scheduled`, body: "Nearest reviews payouts and sends them to your connected payout account.", href: "/growth/dashboard?tab=payouts" });
    n++;
  }
  return n;
}

async function detach(payoutId: string) {
  await db.execute(sql`update growth_commissions set payout_id = null where payout_id = ${payoutId} and status = 'available'`);
}

/** Main owner approves a scheduled payout → one Stripe transfer. Locked so it can never be sent twice. */
export async function sendPayout(payoutId: string, adminId: string, send: (amount: number, account: string, key: string) => Promise<string>) {
  const [po] = await db.update(growthPayouts).set({ status: "sending", approvedBy: adminId, approvedAt: new Date() })
    .where(and(eq(growthPayouts.id, payoutId), eq(growthPayouts.status, "awaiting_approval"))).returning();
  if (!po) return { error: "This payout was already handled." };
  const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, po.partnerId) });
  const [{ amt }] = await rows<{ amt: number }>(sql`select coalesce(sum(amount_cents),0)::int as amt from growth_commissions where payout_id = ${po.id} and status = 'available'`);
  const fail = async (why: string, cancel = false) => {
    await detach(po.id);
    await db.update(growthPayouts).set({ status: cancel ? "cancelled" : "failed", failure: why }).where(eq(growthPayouts.id, po.id));
    if (p && !cancel) await notifyPartner(p, { ref: `payout-failed:${po.id}`, title: "Your payout didn't go through", body: `${why}\nYour balance is safe and goes out with the next payout once this is fixed.`, href: "/growth/dashboard?tab=payouts" });
    return { error: why };
  };
  if (amt <= 0) return fail("Nothing left to pay on this payout.", true);
  if (!p || p.status !== "active") return fail("The partnership isn't active.", true);
  if (!p.stripeAccountId || !p.payoutsEnabled) return fail("The payout account isn't connected or verified yet.");
  try {
    const transferId = await send(amt, p.stripeAccountId, `growth-payout-${po.id}`);
    await db.update(growthPayouts).set({ status: "sent", amountCents: amt, transferId, sentAt: new Date() }).where(eq(growthPayouts.id, po.id));
    await db.execute(sql`update growth_commissions set status = 'paid' where payout_id = ${po.id} and status = 'available'`);
    await notifyPartner(p, { ref: `payout-sent:${po.id}`, title: `Your ${usd(amt)} payout was sent`, body: "It usually reaches your bank or debit card in 1–2 business days.", href: "/growth/dashboard?tab=payouts" });
    return { ok: `Sent ${usd(amt)}.` };
  } catch (e) {
    return fail((e as Error).message?.slice(0, 200) || "Stripe refused the transfer.");
  }
}

/** Failed payout → start a new one for the same money (a new payout row, so a transfer is never repeated). */
export async function retryPayout(payoutId: string) {
  const po = await db.query.growthPayouts.findFirst({ where: eq(growthPayouts.id, payoutId) });
  if (!po || po.status !== "failed") return { error: "Only a failed payout can be retried." };
  const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int as n from growth_payouts where partner_id = ${po.partnerId} and period like ${po.period.slice(0, 7) + "%"}`);
  const [np] = await db.insert(growthPayouts).values({ partnerId: po.partnerId, period: `${po.period.slice(0, 7)}-r${n}`, amountCents: 0 }).returning();
  await db.execute(sql`update growth_commissions set payout_id = ${np.id} where partner_id = ${po.partnerId} and status = 'available' and payout_id is null`);
  const [{ amt }] = await rows<{ amt: number }>(sql`select coalesce(sum(amount_cents),0)::int as amt from growth_commissions where payout_id = ${np.id}`);
  if (amt <= 0) { await detach(np.id); await db.delete(growthPayouts).where(eq(growthPayouts.id, np.id)); return { error: "There's nothing available to pay." }; }
  await db.update(growthPayouts).set({ amountCents: amt }).where(eq(growthPayouts.id, np.id));
  return { ok: `A new ${usd(amt)} payout is ready to approve.` };
}

export async function saveGrowthAccount(a: Stripe.Account) {
  const { destinationLabel } = await import("@/lib/partner-stripe");
  await db.update(growthPartners).set({ payoutsEnabled: Boolean(a.payouts_enabled), payoutDestination: destinationLabel(a), payoutDue: a.requirements?.currently_due?.length ?? 0, updatedAt: new Date() })
    .where(eq(growthPartners.stripeAccountId, a.id));
}

/** Stripe couldn't deliver money from a partner's Stripe balance to their bank/card (connected-account webhook). */
export async function bankPayoutFailed(accountId: string, payoutId: string, reason: string | null) {
  const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.stripeAccountId, accountId) });
  if (!p) return;
  await notifyPartner(p, { ref: `bank-failed:${payoutId}`, title: "Your bank couldn't accept a payout", body: `${reason ? `Stripe said: ${reason}. ` : ""}Update your payout method in your dashboard — the money stays safe in your payout account until then.`, href: "/growth/dashboard?tab=payouts" });
  const { notifyAdmins } = await import("@/lib/outreach");
  const { mainOwnerId } = await import("@/lib/partner");
  const main = await mainOwnerId();
  if (main) await notifyAdmins({ kind: "growth_payout_failed", title: `Growth Partner payout failed at the bank — ${p.displayName}`, href: `/admin/growth?tab=payouts` }, [main]);
}

// ─── Notices on a schedule ───

/** 1st of the month: a summary of last month for every active partner (once). */
export async function sendStatements(now = new Date()) {
  if (ymd(now).slice(8, 10) !== "01") return 0;
  const d = new Date(now.getTime() - 5 * DAY);
  const m = monthKey(d);
  const label = d.toLocaleDateString("en-US", { timeZone: TZ, month: "long", year: "numeric" });
  const list = await db.select().from(growthPartners).where(inArray(growthPartners.status, ["active", "suspended"]));
  let n = 0;
  for (const p of list) {
    const [s] = await rows<{ earned: number; bookings: number }>(sql`select coalesce(sum(amount_cents),0)::int as earned, count(*) filter (where kind = 'commission' and amount_cents > 0)::int as bookings
      from growth_commissions where partner_id = ${p.id} and status <> 'reversed' and to_char(earned_at at time zone ${TZ}, 'YYYY-MM') = ${m}`);
    if (await notifyPartner(p, { ref: `statement:${m}`, title: `Your ${label} statement`, body: `${usd(s.earned)} earned from ${s.bookings} booking side${s.bookings === 1 ? "" : "s"}. Download it from Earnings.`, href: `/growth/dashboard?tab=earnings`, email: p.notify?.statements !== false })) n++;
  }
  return n;
}

/** 30 days before a referral's earning period ends (once per referral). */
export async function endingReminders(now = new Date()) {
  const soon = await rows<{ id: string; partner_id: string }>(sql`select id, partner_id from growth_referrals where status = 'active' and ending_notice_at is null and ends_at is not null and ends_at > ${now} and ends_at <= ${new Date(now.getTime() + 30 * DAY)}`);
  const by = new Map<string, number>();
  for (const r of soon) by.set(r.partner_id, (by.get(r.partner_id) ?? 0) + 1);
  for (const [pid, n] of by) {
    const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, pid) });
    if (p) await notifyPartner(p, { ref: `ending:${ymd(now)}`, title: `${n} referral${n === 1 ? "" : "s"} finish earning within 30 days`, body: "Each referred account earns for 36 months from its first booking. Keep introducing new professionals and customers.", href: "/growth/dashboard?tab=network" });
  }
  if (soon.length) await db.update(growthReferrals).set({ endingNoticeAt: now }).where(inArray(growthReferrals.id, soon.map((s) => s.id)));
  return soon.length;
}

/** A referred professional goes live, or a referred student is verified → one notice to the partner (no names). */
export async function activationNotices(now = new Date()) {
  const list = await rows<{ id: string; partner_id: string; side: string }>(sql`
    select r.id, r.partner_id, r.side from growth_referrals r
    left join professional_profiles pp on pp.user_id = r.user_id
    left join student_profiles sp on sp.user_id = r.user_id
    where r.status = 'active' and r.created_at > ${new Date(now.getTime() - 365 * DAY)}
      and ((r.side = 'pro' and pp.searchable and pp.review_status = 'approved') or (r.account_kind = 'student' and sp.verification_status = 'verified'))
      and not exists (select 1 from growth_notices n where n.partner_id = r.partner_id and n.ref = 'active:' || r.id::text)
    limit 300`);
  let n = 0;
  for (const r of list) {
    const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, r.partner_id) });
    if (!p) continue;
    if (await notifyPartner(p, { ref: `active:${r.id}`, title: r.side === "pro" ? "A professional you brought is now live" : "A student you brought is now verified", body: "You earn when they complete paid bookings.", href: "/growth/dashboard?tab=network", email: p.notify?.referrals !== false })) n++;
  }
  return n;
}

export async function eligibilityNotices(rules: Rules, now = new Date()) {
  const list = await db.select().from(growthPartners).where(and(eq(growthPartners.status, "active"), isNull(growthPartners.pendingLevel)));
  let n = 0;
  for (const p of list) {
    if (p.level >= 3) continue;
    const e = eligibility(p, await referralRows(p.id), rules, now);
    if (!e.eligible || !e.next) continue;
    if (await notifyPartner(p, { ref: `eligible:${e.next}`, title: `You qualify for Level ${e.next}`, body: "Nearest will review your results. If approved, you'll sign an updated agreement and new referrals earn the higher rate.", href: "/growth/dashboard?tab=growth" })) {
      n++;
      const { notifyAdmins } = await import("@/lib/outreach");
      const { mainOwnerId } = await import("@/lib/partner");
      const main = await mainOwnerId();
      if (main) await notifyAdmins({ kind: "growth_eligible", title: `${p.displayName} qualifies for Level ${e.next}`, href: `/admin/growth?tab=promotions` }, [main]);
    }
  }
  return n;
}

// ─── Admin totals (main owner only) ───

export async function programTotals() {
  const [t] = await rows<Row>(sql`
    select
      (select count(*)::int from growth_partners where status in ('approved','active','suspended')) as approved,
      (select count(*)::int from growth_partners where status = 'pending') as pending,
      (select count(*)::int from growth_partners where status = 'waitlisted') as waitlisted,
      (select count(*)::int from growth_partners where status = 'active') as active,
      (select count(*)::int from growth_partners where status = 'suspended') as suspended,
      (select count(*)::int from growth_partners where status = 'terminated') as terminated,
      (select count(*)::int from growth_referrals where side = 'pro' and status = 'active') as pros,
      (select count(*)::int from growth_referrals where account_kind = 'student' and status = 'active') as students,
      (select count(*)::int from growth_referrals where account_kind = 'customer' and status = 'active') as customers,
      (select count(distinct booking_id)::int from growth_commissions where kind = 'commission' and amount_cents > 0 and status <> 'reversed') as bookings,
      (select coalesce(sum(b.price_cents),0)::int from bookings b where b.id in (select booking_id from growth_commissions where kind = 'commission' and amount_cents > 0 and status <> 'reversed')) as gross,
      (select coalesce(sum(b.service_fee_cents),0)::int from bookings b where b.id in (select booking_id from growth_commissions where kind = 'commission' and amount_cents > 0 and status <> 'reversed')) as fees,
      (select coalesce(sum(amount_cents),0)::int from growth_commissions where status <> 'reversed') as earned,
      (select coalesce(sum(amount_cents),0)::int from growth_commissions where status in ('pending','available','held')) as owed,
      (select coalesce(sum(amount_cents),0)::int from growth_commissions where status = 'available') as available,
      (select coalesce(sum(amount_cents),0)::int from growth_commissions where status in ('pending','held')) as pending_amt,
      (select coalesce(sum(amount_cents),0)::int from growth_commissions where status = 'paid') as paid`);
  const n = (k: string) => Number(t[k] ?? 0);
  return {
    approved: n("approved"), pending: n("pending"), waitlisted: n("waitlisted"), active: n("active"), suspended: n("suspended"), terminated: n("terminated"),
    pros: n("pros"), students: n("students"), customers: n("customers"), bookings: n("bookings"), gross: n("gross"), fees: n("fees"),
    earned: n("earned"), owed: n("owed"), available: n("available"), pendingAmt: n("pending_amt"), paid: n("paid"), retained: n("fees") - n("earned"),
  };
}

export { HOLDS_SPOT };
