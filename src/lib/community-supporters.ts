/**
 * Community business supporters (2026-12-02, owner): "Community businesses that support Nearest" on the homepage and
 * the Supporters page. Added from an organization, a community placement or a pop-up ("Add this business to Community
 * Supporters") or straight from Field team → Community supporters. Only with the business's YES; comment optional;
 * logo optional (initials otherwise). Owners' adds go live right away; an assistant's add waits for the owner.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { FieldActor } from "./team";
import { mayWork } from "./team";
import { PLACE_OWNER } from "./field";
import { BUSINESS_TYPES } from "./placements";
import { ORG_KINDS } from "./distribution";

export const SUPPORTER_TAB = "Community Supporters";
export const ADD_LABEL = `Add this business to ${SUPPORTER_TAB}`;
/** What the assistant reads to the business (shown on the form). */
export const ASK_TEXT = (name: string) => `Would it be okay if we listed ${name || "your business"} on our website as a business that supports Nearest? You're welcome to add a short comment, but you don't have to.`;
export const SOURCES = ["org", "placement", "popup", "manual"] as const;
export type SourceType = (typeof SOURCES)[number];
export const STATUS_LABEL: Record<string, string> = { pending: "Waiting for approval", published: "On the website", removed: "Taken off" };

export function initials(name: string) {
  const words = name.replace(/&/g, " ").split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w) && !/^(the|of|and|a)$/i.test(w));
  return (words.slice(0, 2).map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] ?? "").join("") || name.slice(0, 1)).toUpperCase();
}

export type Prefill = { sourceType: SourceType; sourceId: string | null; ownerId: string; name: string; kind: string; cityName: string; state: string; street: string; zip: string; saidYesName: string; saidYesTitle: string };

/** The business behind an organization / placement / pop-up, filled in for the form — null when the actor can't work it. */
export async function prefillFrom(actor: FieldActor, type: string, id: string): Promise<Prefill | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  let r: Record<string, string | null> | undefined;
  if (type === "org") {
    r = (await db.execute(sql`select p.name, p.kind, c.name as city, coalesce(p.state, 'TX') as state, p.street, p.zip, p.contact_name as person, p.spoke_to_title as title, ${PLACE_OWNER} as owner_id
      from card_places p left join cities c on c.id = p.city_id where p.id = ${id}`)).rows[0] as typeof r;
    if (r) r.kind = ORG_KINDS[r.kind ?? ""] ?? r.kind;
  } else if (type === "placement") {
    r = (await db.execute(sql`select d.name, d.category as kind, c.name as city, coalesce(d.state, 'TX') as state, d.street, d.zip, coalesce(d.decision_maker, d.approver_name) as person, null as title, d.owner_id
      from marketing_dropoffs d left join cities c on c.id = d.city_id where d.id = ${id}`)).rows[0] as typeof r;
    if (r) r.kind = BUSINESS_TYPES[r.kind ?? ""] ?? r.kind;
  } else if (type === "popup") {
    r = (await db.execute(sql`select coalesce(nullif(p.host_name, ''), p.name) as name, 'Event host' as kind, p.city_name as city, p.state, p.street, p.zip, p.contact_name as person, null as title, p.owner_id
      from field_popups p where p.id = ${id}`)).rows[0] as typeof r;
  } else return null;
  if (!r || !mayWork(actor, r.owner_id)) return null;
  return { sourceType: type as SourceType, sourceId: id, ownerId: r.owner_id!, name: r.name ?? "", kind: r.kind ?? "", cityName: r.city ?? "", state: r.state ?? "TX", street: r.street ?? "", zip: r.zip ?? "", saidYesName: r.person ?? "", saidYesTitle: r.title ?? "" };
}

/** Already listed (any status) for this organization / placement / pop-up? */
export async function supporterFor(type: SourceType, id: string) {
  const [r] = (await db.execute(sql`select id, status, name from community_supporters where source_type = ${type} and source_id = ${id} limit 1`)).rows as { id: string; status: string; name: string }[];
  return r ?? null;
}

export type SupporterRow = { id: string; owner_id: string; owner: string | null; name: string; kind: string | null; city_name: string | null; state: string | null; street: string | null; zip: string | null; lat: number | null; lng: number | null; comment: string | null; logo_url: string | null; said_yes_name: string; said_yes_title: string | null;
  source_type: string; source_id: string | null; status: string; added_by_name: string | null; added_by: string | null; created_at: string; approved_at: string | null; removed_reason: string | null };

/** Field team list: owners see their area (main owner everyone's); assistants see their team's. */
export async function supportersFor(actor: FieldActor): Promise<SupporterRow[]> {
  return (await db.execute(sql`select s.*, o.first_name as owner, u.first_name as added_by_name from community_supporters s
    left join users o on o.id = s.owner_id left join users u on u.id = s.added_by
    ${actor.scope ? sql`where s.owner_id = ${actor.scope}` : sql``}
    order by case s.status when 'pending' then 0 when 'published' then 1 else 2 end, s.created_at desc limit 300`)).rows as SupporterRow[];
}

export type PublicSupporter = { id: string; name: string; kind: string | null; place: string | null; comment: string | null; logo: string | null; initials: string; since: string };

/** Public: published only, newest first. Never shows who said yes or anything private. */
export async function publicCommunitySupporters(limit = 200): Promise<PublicSupporter[]> {
  const rows = (await db.execute(sql`select id, name, kind, city_name, state, comment, logo_url, coalesce(approved_at, created_at) as since
    from community_supporters where status = 'published' order by coalesce(approved_at, created_at) desc limit ${limit}`)).rows as { id: string; name: string; kind: string | null; city_name: string | null; state: string | null; comment: string | null; logo_url: string | null; since: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, place: r.city_name ? `${r.city_name}${r.state ? `, ${r.state}` : ""}` : null, comment: r.comment, logo: r.logo_url, initials: initials(r.name),
    since: new Date(r.since).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", year: "numeric" }) }));
}
