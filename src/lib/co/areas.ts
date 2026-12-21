import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { startingSide, DALLAS_ZIPS } from "@/lib/areas";

/**
 * Campaign Outreach areas (2026-12-21, owner: "it only lets me assign one city … give me North, East, South and West
 * of the DFW Metroplex … if somebody has one area, I don't need to be duplicating their work to another person").
 *
 * A PLACE is a city — except the City of Dallas, which is split by ZIP into "Dallas (North)", "Dallas (East)" and
 * "Dallas (South)" (the same ZIP split as Admin → Areas). Every place sits in one REGION: North, East, South or West
 * DFW (West = Tarrant, Parker, Johnson and Wise), using the same starting split as Admin → Areas; anything that split
 * doesn't know is "Other". An employee's areas are saved in co_employees.cities — place names, plus "region:<id>"
 * for a whole region. A place is TAKEN when another active employee has it (or its region) as their area, or already
 * holds businesses there.
 */
export type RegionId = "north" | "east" | "south" | "west" | "other";
export const REGIONS: { id: RegionId; label: string; note: string }[] = [
  { id: "north", label: "North DFW", note: "Collin, Denton, north Dallas County, north Dallas" },
  { id: "east", label: "East DFW", note: "Rockwall, Kaufman, Hunt, east Dallas County, east Dallas" },
  { id: "south", label: "South DFW", note: "Ellis, south Dallas County, south Dallas" },
  { id: "west", label: "West DFW", note: "Tarrant, Parker, Johnson, Wise" },
  { id: "other", label: "Other", note: "Places outside the DFW split" },
];
export const regionLabel = (id: string) => REGIONS.find((r) => r.id === id)?.label ?? id;
const TOKEN = "region:";
export const regionToken = (id: RegionId) => `${TOKEN}${id}`;

const isDallas = (city: string | null) => (city ?? "").trim().toLowerCase() === "dallas";
function dallasSide(zip: string | null): "north" | "east" | "south" {
  const z = (zip ?? "").trim().slice(0, 5);
  if (DALLAS_ZIPS.east.includes(z)) return "east";
  if (DALLAS_ZIPS.south.includes(z)) return "south";
  return "north";
}
const DALLAS_NAME = { north: "Dallas (North)", east: "Dallas (East)", south: "Dallas (South)" } as const;

/** The region a business is in. */
export function regionOf(city: string | null, county: string | null, zip: string | null): RegionId {
  if (isDallas(city)) return dallasSide(zip);
  const name = (city ?? "").trim();
  const c = (county ?? "").replace(/\s+county$/i, "").trim();
  const side = startingSide(name, c ? [c] : []);
  if (!side) return "other";
  return side.startsWith("west") ? "west" : (side as RegionId);
}

/** The place a business is in ("Frisco", or "Dallas (East)"). */
export function placeOf(city: string | null, zip: string | null): string {
  if (isDallas(city)) return DALLAS_NAME[dallasSide(zip)];
  return (city ?? "").trim() || "(no city)";
}

/** Split an employee's saved areas into whole regions and single places. Old "Dallas" means every Dallas part. */
export function claimsOf(saved: string[]) {
  const regions = new Set<RegionId>(); const places = new Set<string>();
  for (const s of saved) {
    const v = s.trim(); if (!v) continue;
    if (v.toLowerCase().startsWith(TOKEN)) { const id = v.slice(TOKEN.length).toLowerCase() as RegionId; if (REGIONS.some((r) => r.id === id)) regions.add(id); continue; }
    if (isDallas(v)) { Object.values(DALLAS_NAME).forEach((d) => places.add(d.toLowerCase())); continue; }
    places.add(v.toLowerCase());
  }
  return { regions, places };
}
/** "North DFW, Frisco, Dallas (East)" for showing an employee's areas. */
export function areaText(saved: string[]) {
  return saved.map((s) => s.toLowerCase().startsWith(TOKEN) ? regionLabel(s.slice(TOKEN.length)) : s).join(", ");
}

/** SQL that matches businesses in these places (b = co_businesses). */
export function placesCond(keys: string[]): SQL {
  const parts: SQL[] = [];
  const plain: string[] = [];
  for (const k of keys) {
    const side = (Object.entries(DALLAS_NAME) as ["north" | "east" | "south", string][]).find(([, n]) => n.toLowerCase() === k.toLowerCase())?.[0];
    if (!side) { plain.push(k.toLowerCase()); continue; }
    const z = (list: string[]) => sql.join(list.map((x) => sql`${x}`), sql`, `);
    const zip = sql`left(coalesce(b.zip, ''), 5)`;
    if (side === "east") parts.push(sql`(lower(trim(b.city)) = 'dallas' and ${zip} in (${z(DALLAS_ZIPS.east)}))`);
    else if (side === "south") parts.push(sql`(lower(trim(b.city)) = 'dallas' and ${zip} in (${z(DALLAS_ZIPS.south)}))`);
    else parts.push(sql`(lower(trim(b.city)) = 'dallas' and ${zip} not in (${z([...DALLAS_ZIPS.east, ...DALLAS_ZIPS.south])}))`);
  }
  if (plain.length) parts.push(sql`lower(trim(b.city)) in (${sql.join(plain.map((p) => sql`${p}`), sql`, `)})`);
  return parts.length ? sql`(${sql.join(parts, sql` or `)})` : sql`false`;
}

type Emp = { id: string; employeeNo: string; firstName: string; lastName: string; status: string; cities: string[] };
export type PlaceRow = {
  key: string; region: RegionId; county: string; total: number; ready: number;
  held: { id: string; name: string; n: number }[];        // who already has businesses here
  claimedBy: { id: string; name: string } | null;         // whose saved area this is
};

const empName = (e: Emp) => `${e.employeeNo} ${e.firstName}`;

/** Every place in the campaign with how many are ready, who already has businesses there and whose area it is. */
export async function areaBoard(campaignId: string, emps: Emp[]) {
  const rows = (await db.execute(sql`select b.city, b.zip, b.county, b.assigned_to,
      (b.assigned_to is null and b.phone is not null and b.participation <> 'confirmed' and not b.do_not_contact and b.closed is distinct from 'permanent') ready,
      count(*)::int n
    from co_businesses b where b.campaign_id = ${campaignId} group by 1, 2, 3, 4, 5`)).rows as { city: string | null; zip: string | null; county: string | null; assigned_to: string | null; ready: boolean; n: number }[];
  const byId = new Map(emps.map((e) => [e.id, e]));
  const active = emps.filter((e) => e.status === "active").map((e) => ({ e, c: claimsOf(e.cities) }));
  const map = new Map<string, PlaceRow & { heldMap: Map<string, number> }>();
  for (const r of rows) {
    const key = placeOf(r.city, r.zip); const region = regionOf(r.city, r.county, r.zip);
    let p = map.get(key.toLowerCase());
    if (!p) { p = { key, region, county: (r.county ?? "").replace(/\s+county$/i, ""), total: 0, ready: 0, held: [], claimedBy: null, heldMap: new Map() }; map.set(key.toLowerCase(), p); }
    p.total += Number(r.n);
    if (r.ready) p.ready += Number(r.n);
    if (r.assigned_to) p.heldMap.set(r.assigned_to, (p.heldMap.get(r.assigned_to) ?? 0) + Number(r.n));
  }
  const places: PlaceRow[] = [...map.values()].map(({ heldMap, ...p }) => {
    const held = [...heldMap.entries()].map(([id, n]) => ({ id, name: byId.get(id) ? empName(byId.get(id)!) : "Someone", n })).sort((a, b) => b.n - a.n);
    const owner = active.find(({ c }) => c.places.has(p.key.toLowerCase())) ?? active.find(({ c }) => c.regions.has(p.region));
    return { ...p, held, claimedBy: owner ? { id: owner.e.id, name: empName(owner.e) } : null };
  }).sort((a, b) => a.county.localeCompare(b.county) || a.key.localeCompare(b.key));
  const regions = REGIONS.map((r) => {
    const ps = places.filter((p) => p.region === r.id);
    const owner = active.find(({ c }) => c.regions.has(r.id));
    return { ...r, places: ps, total: ps.reduce((a, p) => a + p.total, 0), ready: ps.reduce((a, p) => a + p.ready, 0), claimedBy: owner ? { id: owner.e.id, name: empName(owner.e) } : null };
  }).filter((r) => r.places.length || r.id !== "other");
  return { places, regions };
}

/** The place keys an employee's saved areas cover in this campaign (regions expanded). */
export async function placesForClaims(campaignId: string, saved: string[]) {
  if (!saved.length) return [];
  const { regions, places } = claimsOf(saved);
  const rows = (await db.execute(sql`select distinct city, zip, county from co_businesses where campaign_id = ${campaignId}`)).rows as { city: string | null; zip: string | null; county: string | null }[];
  const out = new Set<string>();
  for (const r of rows) {
    const key = placeOf(r.city, r.zip);
    if (places.has(key.toLowerCase()) || regions.has(regionOf(r.city, r.county, r.zip))) out.add(key);
  }
  return [...out];
}

/** Saved areas from the employee form: ticked regions + typed places (comma or new line). */
export function areasFromForm(form: FormData) {
  const regions = form.getAll("regions").map(String).filter((r) => REGIONS.some((x) => x.id === r)).map((r) => regionToken(r as RegionId));
  const typed = String(form.get("cities") ?? "").slice(0, 2000).split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  const seen = new Set<string>(); const out: string[] = [];
  for (const v of [...regions, ...typed]) if (!seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  return out;
}
/** Saved areas split for the form: ticked region ids + the places text. */
export function areasForForm(saved: string[]) {
  return { regions: saved.filter((s) => s.toLowerCase().startsWith(TOKEN)).map((s) => s.slice(TOKEN.length).toLowerCase()), places: saved.filter((s) => !s.toLowerCase().startsWith(TOKEN)).join(", ") };
}

/** Another active employee in this campaign already has one of these regions/places as their area. */
export async function areaClash(campaignId: string | null, employeeId: string | null, saved: string[], emps: Emp[]) {
  if (!campaignId || !saved.length) return null;
  const mine = claimsOf(saved);
  for (const o of emps) {
    if (o.id === employeeId || o.status !== "active") continue;
    const c = claimsOf(o.cities);
    const r = [...mine.regions].find((x) => c.regions.has(x));
    if (r) return `${regionLabel(r)} is already ${o.firstName}'s area (${o.employeeNo}).`;
    const pl = [...mine.places].find((x) => c.places.has(x));
    if (pl) return `${saved.find((s) => s.toLowerCase() === pl) ?? pl} is already ${o.firstName}'s area (${o.employeeNo}).`;
  }
  // A region that holds someone else's place (or a place inside someone else's region).
  const board = await areaBoard(campaignId, emps);
  for (const p of board.places) {
    if (!p.claimedBy || p.claimedBy.id === employeeId) continue;
    if (mine.regions.has(p.region) || mine.places.has(p.key.toLowerCase())) return `${p.key} is already ${p.claimedBy.name}'s area — take it off them first, or pick single cities.`;
  }
  return null;
}
