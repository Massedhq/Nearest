import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cityPoint } from "./city-coords";
import { relayMapCards, type MapCard } from "../relay";

/**
 * Nearest LIVE map data (2026-12-03, owner): a real street map (MapLibre + OpenFreeMap) with four views —
 * Find the Gold (relay cards), Student Votes (city totals), Community Locations (businesses that agreed to be listed +
 * public pickups) and Open Spots (professionals: which services are open / Platinum-only / full in each DFW city).
 * Real records only, cities only for people — never a student's name, school, address or exact location.
 */
export const MIN_PUBLIC_VOTES = 3; // a city's votes show once at least this many

export type LiveMapData = {
  cards: MapCard[];
  votes: { city: string; point: [number, number]; votes: number; top: string[] }[];
  places: { id: string; name: string; kind: string | null; address: string | null; city: string | null; point: [number, number]; pickup: boolean; comment: string | null }[];
  spots: { city: string; point: [number, number]; open: number; platinum: number; full: number; cats: { name: string; taken: number; state: "open" | "platinum" | "full" }[] }[];
  categories: string[];
  totals: { cardsActive: number; giftsLeft: number; citiesReached: number; votes: number; places: number };
  at: string;
};

export async function liveMapData(): Promise<LiveMapData> {
  const [cards, voteRows, sup, pick] = await Promise.all([
    relayMapCards(),
    db.execute(sql`select c.name as city, count(*)::int as votes,
        (select array_agg(x.cat order by x.n desc) from (select unnest(v2.categories) as cat, count(*) as n from student_votes v2 where v2.city_id = v.city_id group by 1 order by 2 desc limit 3) x) as top
      from student_votes v join cities c on c.id = v.city_id where v.state = 'TX' group by v.city_id, c.name having count(*) >= ${MIN_PUBLIC_VOTES} order by votes desc`),
    db.execute(sql`select id, name, kind, street, city_name, state, lat, lng, comment from community_supporters where status = 'published'`),
    db.execute(sql`select p.id, p.name, p.street, p.city_name, p.lat, p.lng from pass_pickups p where p.active and p.public and p.kind = 'business'`),
  ]);
  const votes = (voteRows.rows as { city: string; votes: number; top: string[] | null }[]).map((r) => ({ city: r.city, votes: r.votes, top: r.top ?? [], point: cityPoint(r.city) })).filter((r): r is LiveMapData["votes"][number] => !!r.point);
  const places: LiveMapData["places"] = [];
  for (const r of sup.rows as { id: string; name: string; kind: string | null; street: string | null; city_name: string | null; state: string | null; lat: number | null; lng: number | null; comment: string | null }[]) {
    const pt: [number, number] | null = r.lng != null && r.lat != null ? [Number(r.lng), Number(r.lat)] : cityPoint(r.city_name);
    if (pt) places.push({ id: r.id, name: r.name, kind: r.kind, address: [r.street, r.city_name].filter(Boolean).join(", ") || null, city: r.city_name, point: pt, pickup: false, comment: r.comment });
  }
  for (const r of pick.rows as { id: string; name: string; street: string | null; city_name: string | null; lat: number | null; lng: number | null }[]) {
    const pt: [number, number] | null = r.lng != null && r.lat != null ? [Number(r.lng), Number(r.lat)] : cityPoint(r.city_name);
    const same = places.find((p) => p.name.toLowerCase() === r.name.toLowerCase());
    if (same) { same.pickup = true; continue; }
    if (pt) places.push({ id: r.id, name: r.name, kind: "GRANTED card pickup", address: [r.street, r.city_name].filter(Boolean).join(", ") || null, city: r.city_name, point: pt, pickup: true, comment: null });
  }
  // Open spots for professionals (5 open at first, Platinum can go to 10, never past 10).
  const { dfwTargets } = await import("../recruit-targets");
  const { slotLimits, HARD_MAX_PER_CATEGORY } = await import("../slots");
  const [t, lim] = await Promise.all([dfwTargets(), slotLimits()]);
  const list = t.cities;
  const spots: LiveMapData["spots"] = [];
  for (const c of list) {
    const pt = cityPoint(c.name);
    if (!pt) continue;
    const cats = c.cats.map((k) => ({ name: k.name, taken: k.taken, state: (k.taken >= HARD_MAX_PER_CATEGORY ? "full" : k.taken >= lim.firstIn ? "platinum" : "open") as "open" | "platinum" | "full" }));
    spots.push({ city: c.name, point: pt, cats, open: cats.filter((k) => k.state === "open").length, platinum: cats.filter((k) => k.state === "platinum").length, full: cats.filter((k) => k.state === "full").length });
  }
  const reached = new Set<string>();
  for (const c of cards) for (const j of c.journey) if (j.city) reached.add(j.city.toLowerCase());
  return {
    cards, votes, places, spots, categories: list[0]?.cats.map((k) => k.name) ?? [],
    totals: { cardsActive: cards.filter((c) => c.state === "active").length, giftsLeft: cards.filter((c) => c.state === "active" || c.state === "inactive").reduce((n, c) => n + c.remaining, 0), citiesReached: reached.size, votes: votes.reduce((n, v) => n + v.votes, 0), places: places.length },
    at: new Date().toISOString(),
  };
}
