/**
 * Nearest Founding Growth Partners — the numbers (2026-12-30, owner spec). Plain data, safe for client components.
 * The live values come from platform_settings "growth.rules" (main owner edits them in Admin → Growth Partners → Settings);
 * these are the defaults. Rates are copied onto each referral when it's made, so a change here only affects NEW referrals.
 */
export type Rules = {
  rates: [number, number, number]; // cents per eligible side, Level 1 / 2 / 3
  months: number; // earning period per referred account, from its first qualifying booking
  holdDays: number; // a commission stays pending this long after the booking completes (refunds, disputes)
  minPayoutCents: number;
  payoutDay: number; // day of the month payouts are scheduled
  payoutsOn: boolean; // OFF until the owner has tested Stripe payouts end to end
  publicCustomers: boolean; // customer links also credit non-student (18+) customer accounts
  enrollmentOpen: boolean;
  promo: { 2: Promo; 3: Promo };
  cookieDays: number;
};
export type Promo = { minMonths: number; verified: number; booked: number; streak: number };

export const DEFAULT_RULES: Rules = {
  rates: [50, 100, 150],
  months: 36,
  holdDays: 14,
  minPayoutCents: 2500,
  payoutDay: 15,
  payoutsOn: false,
  publicCustomers: false,
  enrollmentOpen: true,
  promo: { 2: { minMonths: 12, verified: 20, booked: 10, streak: 6 }, 3: { minMonths: 24, verified: 50, booked: 25, streak: 6 } },
  cookieDays: 30,
};

export const LEVEL_NAME: Record<number, string> = { 1: "Growth Partner", 2: "Growth Ambassador", 3: "Executive Growth Partner" };
export const FOCUS_LABEL: Record<string, string> = { pro: "Professionals", customer: "Students and customers", both: "Both" };
export const STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for approval", waitlisted: "Waitlist", approved: "Approved — sign agreements", active: "Active",
  suspended: "Suspended", terminated: "Terminated", declined: "Declined",
};
export const COMMISSION_STATUS: Record<string, string> = { pending: "Pending", available: "Available", paid: "Paid", reversed: "Reversed", held: "On hold" };
export const PAYOUT_STATUS: Record<string, string> = { awaiting_approval: "Scheduled", sending: "Sending", sent: "Paid", failed: "Failed", cancelled: "Cancelled" };

export const usd = (c: number) => `${c < 0 ? "−" : ""}$${(Math.abs(c) / 100).toFixed(2)}`;
export const partnerNo = (n: number) => `GP-${String(n).padStart(4, "0")}`;

/** Merge saved rules over the defaults, keeping every number in a sane range. */
export function cleanRules(raw: unknown): Rules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Rules>;
  const n = (v: unknown, def: number, min: number, max: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def; };
  const rates = Array.isArray(r.rates) ? r.rates : DEFAULT_RULES.rates;
  const promo = (k: 2 | 3): Promo => {
    const p = ((r.promo as Rules["promo"] | undefined)?.[k] ?? {}) as Partial<Promo>; const d = DEFAULT_RULES.promo[k];
    return { minMonths: n(p.minMonths, d.minMonths, 0, 120), verified: n(p.verified, d.verified, 0, 10000), booked: n(p.booked, d.booked, 0, 10000), streak: n(p.streak, d.streak, 1, 24) };
  };
  return {
    rates: [n(rates[0], 50, 0, 500), n(rates[1], 100, 0, 500), n(rates[2], 150, 0, 500)],
    months: n(r.months, 36, 1, 120),
    holdDays: n(r.holdDays, 14, 0, 120),
    minPayoutCents: n(r.minPayoutCents, 2500, 100, 100000),
    payoutDay: n(r.payoutDay, 15, 1, 28),
    payoutsOn: r.payoutsOn === true,
    publicCustomers: r.publicCustomers === true,
    enrollmentOpen: r.enrollmentOpen !== false,
    promo: { 2: promo(2), 3: promo(3) },
    cookieDays: n(r.cookieDays, 30, 1, 365),
  };
}
