import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cityPoint } from "./city-coords";
import { relayMapCards, type MapCard } from "../relay";

/**
 * Nearest LIVE data (redesign 2026-12-05, owner): one permanent street map (MapLibre + OpenFreeMap) under six views —
 * All Activity, Golden Cards (the 25 GRANTED Golden Cards: label + city of CLAIMED cards only — never numbers, codes,
 * names, clues or undiscovered cards), Black Card Relay (the student relay cards, city-level journeys), Student Votes
 * (city totals + how they voted), Community Locations (businesses that agreed to be listed + public pickups) and Open
 * Spots for Pros (every DFW city × service: open spots, filled spots, interested students). Real records only. People
 * are never named — cities only.
 */
export const MIN_PUBLIC_VOTES = 3; // a city's vote marker shows once at least this many

type Pt = [number, number];
export type LiveMapData = {
  cards: MapCard[];
  golden: { seq: number; label: string; collected: boolean; city: string | null; at: string | null; point: Pt | null }[];
  votes: { city: string; point: Pt; votes: number; top: string[] }[];
  voteWays: { golden: number; black: number; online: number; other: number; total: number; people: number };
  places: { id: string; name: string; kind: string | null; address: string | null; city: string | null; point: Pt; pickup: boolean; comment: string | null }[];
  spots: { city: string; point: Pt; open: number; full: number; cats: { name: string; taken: number; cap: number; open: number; interested: number }[] }[];
  categories: string[];
  people: { students: number; pros: number };
  totals: { goldenCollected: number; goldenTotal: number; blackActive: number; blackRegistered: number; handoffs: number; blackVotes: number; citiesReached: number; votes: number; places: number; openSpots: number };
  at: string;
};

export async function liveMapData(): Promise<LiveMapData> {
  const { goldenPublic, GOLDEN_TOTAL } = await import("../golden");
  await (await import("../black-cards")).backfillMaterials().catch(() => undefined);
  const [cards, golden, voteRows, ways, sup, pick, interest, people, voteCities] = await Promise.all([
    relayMapCards(),
    goldenPublic(),
    db.execute(sql`select c.name as city, count(*)::int as votes,
        (select array_agg(x.cat order by x.n desc) from (select unnest(v2.categories) as cat, count(*) as n from student_votes v2 where v2.city_id = v.city_id group by 1 order by 2 desc limit 3) x) as top
      from student_votes v join cities c on c.id = v.city_id where v.state = 'TX' group by v.city_id, c.name having count(*) >= ${MIN_PUBLIC_VOTES} order by votes desc`),
    // How students voted: a Golden Card holder's votes, Black Card (relay) votes, online, everything else (printed cards, posters…).
    db.execute(sql`select
        count(*) filter (where exists (select 1 from golden_cards g where g.claimed_by = v.user_id))::int as golden,
        count(*) filter (where v.channel = 'gold' and not exists (select 1 from golden_cards g where g.claimed_by = v.user_id))::int as black,
        count(*) filter (where v.channel = 'online' and not exists (select 1 from golden_cards g where g.claimed_by = v.user_id))::int as online,
        count(*)::int as total, count(distinct coalesce(v.user_id::text, v.session_id))::int as people
      from student_votes v`),
    db.execute(sql`select id, name, kind, street, city_name, state, lat, lng, comment from community_supporters where status = 'published'`),
    db.execute(sql`select p.id, p.name, p.street, p.city_name, p.lat, p.lng, p.materials_at from pass_pickups p where p.active and p.public and p.kind = 'business'`),
    db.execute(sql`select c.name as city, x.cat, count(*)::int as n from student_votes v join cities c on c.id = v.city_id, unnest(v.categories) as x(cat) where v.state = 'TX' group by 1, 2`),
    db.execute(sql`select (select count(*)::int from users where account_type = 'student') as students,
        (select count(*)::int from professional_profiles where entry_paid_at is not null and placement_released_at is null) as pros`),
    db.execute(sql`select distinct c.name from student_votes v join cities c on c.id = v.city_id where v.state = 'TX'`),
  ]);
  const votes = (voteRows.rows as { city: string; votes: number; top: string[] | null }[]).map((r) => ({ city: r.city, votes: r.votes, top: r.top ?? [], point: cityPoint(r.city) })).filter((r): r is LiveMapData["votes"][number] => !!r.point);
  const w = ways.rows[0] as { golden: number; black: number; online: number; total: number; people: number };
  const places: LiveMapData["places"] = [];
  for (const r of sup.rows as { id: string; name: string; kind: string | null; street: string | null; city_name: string | null; lat: number | null; lng: number | null; comment: string | null }[]) {
    const pt: Pt | null = r.lng != null && r.lat != null ? [Number(r.lng), Number(r.lat)] : cityPoint(r.city_name);
    if (pt) places.push({ id: r.id, name: r.name, kind: r.kind, address: [r.street, r.city_name].filter(Boolean).join(", ") || null, city: r.city_name, point: pt, pickup: false, comment: r.comment });
  }
  // Black Card stores (2026-12-05): on the map once "Show on the map" is on — the street address (and exact spot) only
  // after the materials are dropped off (materials_at); before that, the city only.
  for (const r of pick.rows as { id: string; name: string; street: string | null; city_name: string | null; lat: number | null; lng: number | null; materials_at: string | null }[]) {
    const open = !!r.materials_at;
    const pt: Pt | null = open && r.lng != null && r.lat != null ? [Number(r.lng), Number(r.lat)] : cityPoint(r.city_name);
    const same = places.find((p) => p.name.toLowerCase() === r.name.toLowerCase());
    if (same) { same.pickup = true; continue; }
    if (pt) places.push({ id: r.id, name: r.name, kind: open ? "GRANTED card pickup" : "GRANTED card pickup — coming soon", address: open ? [r.street, r.city_name].filter(Boolean).join(", ") || null : null, city: r.city_name, point: pt, pickup: true, comment: null });
  }
  // Open spots for professionals: every city + service opens with growth.target_per_category (5) spots; an owner may
  // authorize ONE more opening up to growth.cap_per_category (never past 10). Same rule as enrollment (src/lib/slots.ts).
  const { dfwTargets } = await import("../recruit-targets");
  const { slotLimits, HARD_MAX_PER_CATEGORY } = await import("../slots");
  const [t, lim, openings] = await Promise.all([dfwTargets(), slotLimits(), db.execute(sql`select o.city_id, o.category_id from slot_openings o`)]);
  const opened = new Set((openings.rows as { city_id: number; category_id: number }[]).map((o) => `${o.city_id}:${o.category_id}`));
  const want = new Map<string, number>();
  for (const r of interest.rows as { city: string; cat: string; n: number }[]) want.set(`${r.city.toLowerCase()}|${r.cat}`, r.n);
  const spots: LiveMapData["spots"] = [];
  for (const c of t.cities) {
    const pt = cityPoint(c.name);
    if (!pt) continue;
    const cats = c.cats.map((k) => {
      const cap = Math.min(HARD_MAX_PER_CATEGORY, opened.has(`${c.id}:${k.id}`) ? lim.cap : lim.firstIn);
      return { name: k.name, taken: k.taken, cap, open: Math.max(0, cap - k.taken), interested: want.get(`${c.name.toLowerCase()}|${k.name}`) ?? 0 };
    });
    spots.push({ city: c.name, point: pt, cats, open: cats.reduce((n, k) => n + k.open, 0), full: cats.filter((k) => k.open === 0).length });
  }
  const goldenOut = golden.map((g) => ({ ...g, point: g.collected ? cityPoint(g.city) : null }));
  const reached = new Set<string>((voteCities.rows as { name: string }[]).map((r) => r.name.toLowerCase()));
  for (const c of cards) for (const j of c.journey) if (j.city) reached.add(j.city.replace(/, TX$/, "").toLowerCase());
  for (const g of goldenOut) if (g.city) reached.add(g.city.toLowerCase());
  const ppl = people.rows[0] as { students: number; pros: number };
  return {
    cards, golden: goldenOut, votes, places, spots, categories: t.cats.map((k) => k.name),
    voteWays: { golden: w.golden, black: w.black, online: w.online, other: Math.max(0, w.total - w.golden - w.black - w.online), total: w.total, people: w.people },
    people: { students: ppl.students, pros: ppl.pros },
    totals: {
      goldenCollected: goldenOut.filter((g) => g.collected).length, goldenTotal: GOLDEN_TOTAL,
      blackActive: cards.filter((c) => c.state === "active").length, blackRegistered: cards.filter((c) => c.claimed > 0).length,
      handoffs: cards.reduce((n, c) => n + c.handoffs, 0), blackVotes: w.black,
      citiesReached: reached.size, votes: w.total, places: places.length, openSpots: spots.reduce((n, s) => n + s.open, 0),
    },
    at: new Date().toISOString(),
  };
}
