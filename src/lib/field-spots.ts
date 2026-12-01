import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Spots & events + Marketing drop-offs (2026-11-29, owner). Both belong to a team (owner_id = the owner the assistant
 * works for). Spots = places students or professionals gather (scouted, never approached). Drop-offs = businesses that
 * said yes to our posters / flyers / cards / counter display — the owner is alerted with what to bring, how and when.
 * Each drop-off has its own QR (/d/<code>). Since 2026-12-01 these are Community placements (src/lib/placements.ts): the QR
 * opens /card?poster=1 and votes are counted by student_votes.dropoff_id (older ones by ad_visits utm_campaign dropoff-<code>).
 */
export const AUDIENCE: Record<string, string> = { students: "Students", pros: "Professionals", both: "Both" };
export const SPOT_KINDS: Record<string, string> = {
  rink: "Skating rink", mall: "Mall / food court", park: "Park", games: "Games / sports", youth_night: "Youth night",
  event: "One-time event", beauty_supply: "Beauty supply", cosmetology: "Cosmetology school", expo: "Expo / vendor market", other: "Other",
};
export const AGES: Record<string, string> = { high_school: "High school", college: "College", mixed: "Mixed", adults: "Adults" };
export const DELIVERY: Record<string, string> = { anyone: "Drop off with anyone", person: "Hand to a specific person", they: "They put it up", we: "We put it up ourselves" };
export const POSTER_SIZES = ["11x17", "8.5x11", "18x24", "24x36"];
export const PLACEMENTS = ["Front window", "Bulletin board", "By the register", "Counter", "Front door", "Other"];
export const RESTOCK_DAYS = 30;
/** Votes this close to a spot ("worth a visit"). */
export const WORTH_A_VISIT = 25;

export const newQrCode = () => randomBytes(5).toString("hex");
export const dropoffCampaign = (code: string) => `dropoff-${code}`;
export const dropoffVoteUrl = (code: string) => `/vote?utm_source=poster&utm_medium=dropoff&utm_campaign=${dropoffCampaign(code)}`;

export type SpotRow = { id: string; ownerId: string; name: string; audience: string; kind: string; address: string | null; city: string | null; whenText: string | null;
  eventAt: string | null; ages: string | null; source: string | null; notes: string | null; by: string | null; createdAt: string; votes: number; owner: string | null };

/** Spots for a team (scope null = every team, main owner). votes = student votes from the spot's city. */
export async function spotsFor(scope: string | null) {
  return (await db.execute(sql`select s.id, s.owner_id as "ownerId", s.name, s.audience, s.kind, s.address, c.name as city, s.when_text as "whenText", s.event_at as "eventAt",
      s.ages, s.source, s.notes, u.first_name as by, s.created_at as "createdAt", o.first_name as owner,
      (select count(*)::int from student_votes v where v.city_id = s.city_id) as votes
    from field_spots s left join cities c on c.id = s.city_id left join users u on u.id = s.created_by left join users o on o.id = s.owner_id
    where s.active ${scope ? sql`and s.owner_id = ${scope}` : sql``}
      and (s.event_at is null or s.event_at > now() - interval '1 day')
    order by votes desc, s.created_at desc limit 300`)).rows as SpotRow[];
}

export type DropoffRow = { id: string; ownerId: string; name: string; audience: string; address: string | null; city: string | null; approverName: string; approverContact: string | null;
  approvedOn: string | null; posters: number; posterSize: string | null; flyers: number; cards: number; displays: number; placement: string | null; delivery: string; deliverTo: string | null;
  whenText: string | null; deliverOn: string | null; notes: string | null; photoUrl: string | null; status: string; qrCode: string; opens: number; deliveredAt: string | null;
  deliveredPhoto: string | null; restockOn: string | null; by: string | null; createdBy: string | null; owner: string | null; votes: number; createdAt: string;
  locationCode: string | null; category: string | null; material: string | null; headline: string | null; phone: string | null; contactEmail: string | null; decisionMaker: string | null;
  approachedOn: string | null; contactMethod: string | null; declineReason: string | null; followUpOn: string | null; startOn: string | null; endOn: string | null;
  removedOn: string | null; extendedAt: string | null; feedback: string | null; earlyRemovalOk: boolean; recognitionOk: boolean; recognition: string[];
  agreementName: string | null; agreementAt: string | null; registered: number };

export async function dropoffsFor(scope: string | null, status?: string[], id?: string) {
  return (await db.execute(sql`select d.id, d.owner_id as "ownerId", d.name, d.audience, d.address, c.name as city, d.approver_name as "approverName", d.approver_contact as "approverContact",
      d.approved_on as "approvedOn", d.posters, d.poster_size as "posterSize", d.flyers, d.cards, d.displays, d.placement, d.delivery, d.deliver_to as "deliverTo",
      d.when_text as "whenText", d.deliver_on as "deliverOn", d.notes, d.photo_url as "photoUrl", d.status, d.qr_code as "qrCode", d.opens, d.delivered_at as "deliveredAt",
      d.delivered_photo as "deliveredPhoto", d.restock_on as "restockOn", u.first_name as by, d.created_by as "createdBy", o.first_name as owner, d.created_at as "createdAt",
      d.location_code as "locationCode", d.category, d.material, d.headline, d.phone, d.contact_email as "contactEmail", d.decision_maker as "decisionMaker",
      d.approached_on as "approachedOn", d.contact_method as "contactMethod", d.decline_reason as "declineReason", d.follow_up_on as "followUpOn", d.start_on as "startOn", d.end_on as "endOn",
      d.removed_on as "removedOn", d.extended_at as "extendedAt", d.feedback, d.early_removal_ok as "earlyRemovalOk", d.recognition_ok as "recognitionOk", d.recognition,
      d.agreement_name as "agreementName", d.agreement_at as "agreementAt",
      (select count(*)::int from student_votes v where v.dropoff_id = d.id or v.ad_visit_id in (select av.id from ad_visits av where av.utm_campaign = 'dropoff-' || d.qr_code)) as votes,
      (select count(*)::int from student_votes v where (v.dropoff_id = d.id or v.ad_visit_id in (select av.id from ad_visits av where av.utm_campaign = 'dropoff-' || d.qr_code)) and v.user_id is not null) as registered
    from marketing_dropoffs d left join cities c on c.id = d.city_id left join users u on u.id = d.created_by left join users o on o.id = d.owner_id
    where true ${scope ? sql`and d.owner_id = ${scope}` : sql``} ${status?.length ? sql`and d.status in ${status}` : sql``} ${id ? sql`and d.id = ${id}` : sql``}
    order by coalesce(d.deliver_on, '9999') , c.name, d.created_at desc limit 300`)).rows as DropoffRow[];
}

/** "1 poster (11x17), 50 business cards" */
export function materials(d: { posters: number; posterSize: string | null; flyers: number; cards: number; displays: number }) {
  const a: string[] = [];
  if (d.posters) a.push(`${d.posters} poster${d.posters > 1 ? "s" : ""}${d.posterSize ? ` (${d.posterSize})` : ""}`);
  if (d.flyers) a.push(`${d.flyers} flyer${d.flyers > 1 ? "s" : ""}`);
  if (d.cards) a.push(`${d.cards} business card${d.cards > 1 ? "s" : ""}`);
  if (d.displays) a.push(`${d.displays} counter display${d.displays > 1 ? "s" : ""}`);
  return a.join(", ");
}

/** What to print and pack for every drop-off still waiting. */
export function packList(rows: DropoffRow[]) {
  const t = { posters: 0, flyers: 0, cards: 0, displays: 0, sizes: {} as Record<string, number> };
  for (const r of rows) {
    t.posters += r.posters; t.flyers += r.flyers; t.cards += r.cards; t.displays += r.displays;
    if (r.posters) t.sizes[r.posterSize ?? "any size"] = (t.sizes[r.posterSize ?? "any size"] ?? 0) + r.posters;
  }
  return t;
}

/** The delivery line the owner reads: "Hand to Maria (manager). Tue after 2 PM. Goes by the register." */
export function deliveryLine(d: { delivery: string; deliverTo: string | null; whenText: string | null; deliverOn: string | null; placement: string | null }, dayLabel: (s: string) => string) {
  const who = d.delivery === "person" && d.deliverTo ? `Hand to ${d.deliverTo}` : DELIVERY[d.delivery] ?? d.delivery;
  const when = [d.deliverOn ? dayLabel(d.deliverOn) : null, d.whenText].filter(Boolean).join(", ") || "any time during their hours";
  return `${who}. ${when.charAt(0).toUpperCase()}${when.slice(1)}.${d.placement ? ` Goes: ${d.placement.toLowerCase()}.` : ""}`;
}
