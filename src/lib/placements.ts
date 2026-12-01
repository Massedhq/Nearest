import "server-only";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { db, marketingDropoffs, nearestCardBatches } from "@/db";
import { getSettings } from "@/lib/settings";

/**
 * Community placements — "VOTE TO BRING STUDENT PRICES TO YOUR CITY." (2026-12-01, owner). A placement is a
 * marketing_dropoffs row: a local business that lets Nearest put up a poster / counter card. There's NO set time frame
 * (owner, 2026-12-01): it stays up until the business asks us to take it down — a take-down day is only set when they
 * give one. Each location has its own QR (/d/<qr_code>) and location code (NCP-0001).
 * Scanning the QR opens the normal vote (/card?poster=1, cookie nearest_poster). After the vote the student's
 * GRANTED discount comes from the distributor's POSTER campaign (nearest_card_batches.purpose = "poster": its own
 * 16-digit number, code 777) — nothing to type. The same number + 777 can also be typed on /card.
 * Posters never use the online wheel and never touch the GRANTED card pools.
 */
export const POSTER_COOKIE = "nearest_poster";
export const POSTER_COOKIE_HOURS = 2;
export const POSTER_CODE = "777";

/** Every status a placement can have. "expired" is shown, never stored (up + past the take-down day the business gave). */
export const STAGES: Record<string, string> = {
  prospect: "Prospect", contacted: "Contacted", follow_up: "Follow-up required", declined: "Declined",
  approved: "Approved", scheduled: "Scheduled", up: "Active", expired: "Take-down day passed", extended: "Extended", removed: "Removed",
};
/** Statuses that can be picked on the form (the rest come from actions: installed, extended, removed). */
export const PICKABLE = ["prospect", "contacted", "follow_up", "declined", "approved"] as const;
export const BUSINESS_TYPES: Record<string, string> = {
  donut: "Donut shop", coffee: "Coffee shop", restaurant: "Restaurant", fast_food: "Fast food", beauty_supply: "Beauty supply store",
  barbershop: "Barbershop", clothing: "Clothing store", sneakers: "Sneaker store", laundromat: "Laundromat", apartments: "Apartment community",
  grocery: "Grocery store", convenience: "Convenience store", gas: "Gas station", community_center: "Community center",
  rec_center: "Recreation center", retail: "Local retail", student: "Student-oriented business", other: "Other",
};
export const MATERIALS: Record<string, string> = {
  card_5x7: "5 × 7 counter card", poster_letter: "8.5 × 11 window or wall poster", flyer_4x6: "4 × 6 flyers", poster_large: "Large poster",
};
/** Poster headlines — the main one first. Picked per location so their results can be compared. */
export const HEADLINES = [
  "VOTE TO BRING STUDENT PRICES TO YOUR CITY.",
  "BRING STUDENT PRICES TO YOUR AREA. CAST YOUR VOTE.",
  "YOUR CITY. YOUR VOTE. STUDENT PRICES.",
  "WANT STUDENT PRICES IN YOUR CITY? VOTE.",
  "YOUR STATUS. YOUR VOTE. YOUR BENEFITS.",
  "MAKE YOUR STUDENT STATUS COUNT.",
];
export const CONTACT_METHODS: Record<string, string> = { in_person: "In person", phone: "Phone", email: "Email", other: "Other" };
export const RECOGNITION: Record<string, string> = {
  certificate: "Digital participation certificate", social: "Social media thank-you", summary: "Campaign participation summary", directory: "Participating business list",
};

/** How many days before a business's own take-down day to flag it (no set placement period). */
export async function placementDays() {
  const s = await getSettings();
  return { soon: Math.max(0, Number(s["community.ending_soon_days"] ?? 2) || 0) };
}

/** The status people read: an installed placement past its end date shows as Expired; extended ones as Extended. */
export function shownStage(d: { status: string; endOn: string | null; extendedAt?: Date | string | null; deliverOn?: string | null }, today: string) {
  if (d.status === "up" && d.endOn && d.endOn < today) return "expired";
  if (d.status === "up" && d.extendedAt) return "extended";
  if (d.status === "approved" && d.deliverOn) return "scheduled";
  return d.status;
}

/** NCP-0001, NCP-0002 … for every placement that doesn't have one yet (oldest first). Safe to call often. */
export async function ensureLocationCodes() {
  const missing = (await db.execute(sql`select id from marketing_dropoffs where location_code is null order by created_at, id limit 500`)).rows as { id: string }[];
  for (const m of missing) {
    for (let i = 0; i < 5; i++) {
      // The unique index refuses a code someone else just took — then try the next one.
      const r = await db.execute(sql`update marketing_dropoffs set location_code = 'NCP-' || lpad(((select coalesce(max(substring(location_code from 5)::int), 0) from marketing_dropoffs where location_code ~ '^NCP-[0-9]+$') + 1)::text, 4, '0')
        where id = ${m.id} and location_code is null returning location_code`).catch(() => ({ rows: [] }));
      if (r.rows.length) break;
    }
  }
}

/** A distributor's open poster discount campaign (published, on, not past Valid thru, discounts left), newest first. */
export async function posterCampaignFor(ownerId: string) {
  const r = (await db.execute(sql`select id from nearest_card_batches where purpose = 'poster' and distributor_id = ${ownerId} and not draft and status = 'active'
    and valid_thru >= now() and claimed < count order by created_at desc limit 1`)).rows[0] as { id: string } | undefined;
  return r ? ((await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, r.id) })) ?? null) : null;
}

/** Every poster campaign (main owner: all; others: their own). */
export async function posterCampaigns(distributorId: string | null) {
  return (await db.execute(sql`select b.id, b.name, b.amount_cents as "amountCents", b.count, b.claimed, b.status, b.valid_thru as "validThru", b.shared_number as number,
      b.shared_code as code, b.distributor_id as "distributorId", u.first_name as distributor, b.created_at as "createdAt"
    from nearest_card_batches b left join users u on u.id = b.distributor_id
    where b.purpose = 'poster' ${distributorId ? sql`and b.distributor_id = ${distributorId}` : sql``} order by u.first_name, b.created_at desc`)).rows as
    { id: string; name: string; amountCents: number; count: number; claimed: number; status: string; validThru: string; number: string; code: string; distributorId: string; distributor: string | null; createdAt: string }[];
}

/** The placement this browser scanned (cookie), while it's still up or waiting to go up. */
export async function currentPoster() {
  const code = (await cookies()).get(POSTER_COOKIE)?.value ?? "";
  if (!/^[0-9a-f]{10}$/.test(code)) return null;
  const d = await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.qrCode, code) });
  if (!d || d.status === "removed") return null;
  return d;
}

/** Votes / registrations / discounts / bookings that came through one placement's QR (or the older /vote QR). */
export const PLACEMENT_VOTES = sql`(v.dropoff_id = d.id or v.ad_visit_id in (select av.id from ad_visits av where av.utm_campaign = 'dropoff-' || d.qr_code))`;

export type PlacementPerf = {
  id: string; name: string; locationCode: string | null; category: string | null; material: string | null; headline: string | null; status: string;
  city: string | null; ownerId: string; distributor: string | null; startOn: string | null; endOn: string | null; extendedAt: string | null; deliverOn: string | null;
  approachedOn: string | null; createdAt: string; scans: number; votes: number; registered: number; rewards: number; redeemed: number; bookings: number;
};

/** Per-placement results. scope = one distributor (null = all, main owner). from/to = vote dates (YYYY-MM-DD, Central). */
export async function placementPerformance(scope: string | null, from?: string, to?: string): Promise<PlacementPerf[]> {
  const when = sql`${from ? sql`and (v.created_at at time zone 'America/Chicago')::date >= ${from}::date` : sql``} ${to ? sql`and (v.created_at at time zone 'America/Chicago')::date <= ${to}::date` : sql``}`;
  return (await db.execute(sql`select d.id, d.name, d.location_code as "locationCode", d.category, d.material, d.headline, d.status, c.name as city, d.owner_id as "ownerId",
      o.first_name as distributor, d.start_on as "startOn", d.end_on as "endOn", d.extended_at as "extendedAt", d.deliver_on as "deliverOn", d.approached_on as "approachedOn", d.created_at as "createdAt",
      d.opens as scans,
      (select count(*) from student_votes v where ${PLACEMENT_VOTES} ${when})::int as votes,
      (select count(*) from student_votes v where ${PLACEMENT_VOTES} and v.user_id is not null ${when})::int as registered,
      (select count(*) from nearest_cards nc join nearest_card_batches b on b.id = nc.batch_id join student_votes v on v.user_id = nc.student_id
        where b.purpose = 'poster' and nc.shared and ${PLACEMENT_VOTES} ${when})::int as rewards,
      (select count(*) from nearest_cards nc join nearest_card_batches b on b.id = nc.batch_id join student_votes v on v.user_id = nc.student_id
        where b.purpose = 'poster' and nc.shared and nc.credit_id is not null and ${PLACEMENT_VOTES} ${when})::int as redeemed,
      (select count(*) from bookings bk join student_votes v on v.user_id = bk.student_id where bk.status = 'completed' and bk.created_at >= v.created_at and ${PLACEMENT_VOTES} ${when})::int as bookings
    from marketing_dropoffs d left join cities c on c.id = d.city_id left join users o on o.id = d.owner_id
    where true ${scope ? sql`and d.owner_id = ${scope}` : sql``}
    order by d.created_at desc limit 2000`)).rows as PlacementPerf[];
}

/** Roll per-placement rows up by one field (city, business type, distributor, material, headline). */
export function rollUp(rows: PlacementPerf[], key: (r: PlacementPerf) => string) {
  const m = new Map<string, { label: string; places: number; scans: number; votes: number; registered: number; rewards: number }>();
  for (const r of rows) {
    const k = key(r) || "—";
    const a = m.get(k) ?? { label: k, places: 0, scans: 0, votes: 0, registered: 0, rewards: 0 };
    a.places++; a.scans += r.scans; a.votes += r.votes; a.registered += r.registered; a.rewards += r.rewards;
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.votes - a.votes || b.scans - a.scans);
}
