import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, demoProfiles, demoRequests, cities, categories, platformSettings } from "@/db";
import { DEMO_SEED } from "./demo-seed";
import { MAX_PRICE_CENTS as STUDENT_CAP_CENTS } from "./pricing";

/*
 * Marketplace Demo Profiles (2026-12-29, owner spec). Sample professionals in their OWN tables. They show only AFTER
 * every real professional (search, browse), always labeled "Sample profile", with "Request This Service" instead of
 * Book. Nothing here touches users, professional_profiles, slots, bookings, payments, notifications or ad events.
 */

export const DEMO_LIMITS = { services: 8, portfolio: 9, specialties: 6, bioMax: 600 };
export const SAMPLE_NOTE = "This is a sample profile — it shows the kind of professionals coming to Nearest. It can't be booked. Request a service and we'll let you know when a professional near you offers it.";

const SEED_MARK = "demo.seeded_v1";
export type DemoService = { name: string; priceCents: number; minutes: number };

/** Loads the first 50 profiles ONCE (marker in platform_settings). Never runs again — deleted ones never come back. */
export async function ensureDemoSeed() {
  const [claimed] = await db.insert(platformSettings).values({ key: SEED_MARK, value: true }).onConflictDoNothing().returning({ key: platformSettings.key });
  if (!claimed) return;
  const [cs, cats] = await Promise.all([
    db.select({ id: cities.id, name: cities.name }).from(cities).where(eq(cities.state, "TX")),
    db.select({ id: categories.id, name: categories.name }).from(categories),
  ]);
  const city = (n: string) => cs.find((c) => c.name.toLowerCase() === n.toLowerCase())?.id ?? null;
  const cat = (n: string) => cats.find((c) => c.name.toLowerCase() === n.toLowerCase())?.id ?? null;
  const rows = DEMO_SEED.map((d) => ({
    seedKey: d.key, displayName: d.name, businessName: d.business, cityId: city(d.city), categoryId: cat(d.cat), bio: d.bio,
    specialties: d.specialties, services: d.services.map(([name, dollars, minutes]) => ({ name, priceCents: Math.min(dollars * 100, STUDENT_CAP_CENTS), minutes })),
    portfolio: [], active: false,
  }));
  await db.insert(demoProfiles).values(rows).onConflictDoNothing();
}

/* ── What visitors see ── */

export type DemoCard = {
  id: string; displayName: string; businessName: string | null; photoUrl: string | null; city: string | null; category: string | null;
  minPrice: number | null; firstService: string | null; services: string[]; photos: string[];
};

const toCard = (r: { d: typeof demoProfiles.$inferSelect; city: string | null; category: string | null }): DemoCard => {
  const svc = [...(r.d.services ?? [])].sort((a, b) => a.priceCents - b.priceCents);
  return {
    id: r.d.id, displayName: r.d.displayName, businessName: r.d.businessName, photoUrl: r.d.photoUrl, city: r.city, category: r.category,
    minPrice: svc[0]?.priceCents ?? null, firstService: svc[0]?.name ?? null, services: (r.d.services ?? []).map((s) => s.name), photos: (r.d.portfolio ?? []).slice(0, 3),
  };
};

/** The whole feature's on/off switch is the profiles' own Active flag; inactive = completely hidden. */
export async function publicDemos(o: { categoryId?: number | null; q?: string | null; market?: string | null; cityId?: number | null; underCents?: number | null; limit?: number } = {}) {
  const where: SQL[] = [eq(demoProfiles.active, true)];
  if (o.categoryId) where.push(eq(demoProfiles.categoryId, o.categoryId));
  if (o.cityId) where.push(eq(demoProfiles.cityId, o.cityId));
  else if (o.market) where.push(sql`exists (select 1 from city_counties cc join counties co on co.id = cc.county_id where cc.city_id = ${demoProfiles.cityId} and co.market = ${o.market})`);
  if (o.q?.trim()) {
    const q = `%${o.q.trim().slice(0, 60)}%`;
    where.push(or(ilike(demoProfiles.displayName, q), ilike(demoProfiles.businessName, q), sql`${demoProfiles.services}::text ilike ${q}`, sql`${demoProfiles.specialties}::text ilike ${q}`, ilike(categories.name, q))!);
  }
  if (o.underCents) where.push(sql`exists (select 1 from jsonb_array_elements(${demoProfiles.services}) s where (s->>'priceCents')::int <= ${o.underCents})`);
  const rows = await db.select({ d: demoProfiles, city: cities.name, category: categories.name }).from(demoProfiles)
    .leftJoin(cities, eq(cities.id, demoProfiles.cityId)).leftJoin(categories, eq(categories.id, demoProfiles.categoryId))
    .where(and(...where)).orderBy(asc(categories.name), asc(demoProfiles.displayName)).limit(o.limit ?? 60);
  return rows.map(toCard);
}

export async function demoById(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await db.select({ d: demoProfiles, city: cities.name, category: categories.name }).from(demoProfiles)
    .leftJoin(cities, eq(cities.id, demoProfiles.cityId)).leftJoin(categories, eq(categories.id, demoProfiles.categoryId))
    .where(eq(demoProfiles.id, id)).limit(1);
  return r ?? null;
}

/* ── Admin ── */

export type DemoFilters = { q?: string; city?: string; cat?: string; status?: string };
export function readDemoFilters(sp: Record<string, string | string[] | undefined>): DemoFilters {
  const one = (k: string) => { const v = sp[k]; return typeof v === "string" ? v.slice(0, 80) : undefined; };
  return { q: one("q"), city: one("city"), cat: one("cat"), status: one("status") };
}

export async function adminDemos(f: DemoFilters) {
  const where: SQL[] = [];
  if (f.q?.trim()) { const q = `%${f.q.trim()}%`; where.push(or(ilike(demoProfiles.displayName, q), ilike(demoProfiles.businessName, q))!); }
  if (f.city && /^\d+$/.test(f.city)) where.push(eq(demoProfiles.cityId, Number(f.city)));
  if (f.cat && /^\d+$/.test(f.cat)) where.push(eq(demoProfiles.categoryId, Number(f.cat)));
  if (f.status === "active") where.push(eq(demoProfiles.active, true));
  if (f.status === "inactive") where.push(eq(demoProfiles.active, false));
  return db.select({ d: demoProfiles, city: cities.name, category: categories.name,
    requests: sql<number>`(select count(*)::int from ${demoRequests} r where r.demo_id = ${demoProfiles.id})` })
    .from(demoProfiles).leftJoin(cities, eq(cities.id, demoProfiles.cityId)).leftJoin(categories, eq(categories.id, demoProfiles.categoryId))
    .where(where.length ? and(...where) : undefined).orderBy(asc(categories.name), asc(demoProfiles.displayName));
}

export async function demoStats() {
  const rows = await db.select({ active: demoProfiles.active, city: cities.name, category: categories.name }).from(demoProfiles)
    .leftJoin(cities, eq(cities.id, demoProfiles.cityId)).leftJoin(categories, eq(categories.id, demoProfiles.categoryId));
  const tally = (pick: (r: (typeof rows)[number]) => string | null) => {
    const m = new Map<string, { total: number; active: number }>();
    for (const r of rows) { const k = pick(r) ?? "Not set"; const t = m.get(k) ?? { total: 0, active: 0 }; t.total++; if (r.active) t.active++; m.set(k, t); }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));
  };
  const [{ n: requests }] = await db.select({ n: sql<number>`count(*)::int` }).from(demoRequests);
  return { total: rows.length, active: rows.filter((r) => r.active).length, inactive: rows.filter((r) => !r.active).length, byCategory: tally((r) => r.category), byCity: tally((r) => r.city), requests };
}

export async function demoChoices() {
  const [cs, cats] = await Promise.all([
    db.select({ id: cities.id, name: cities.name }).from(cities)
      .where(sql`exists (select 1 from city_counties cc join counties co on co.id = cc.county_id where cc.city_id = ${cities.id} and co.market = 'DFW')`).orderBy(asc(cities.name)),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort)),
  ]);
  // One row per city name (duplicate city records share a name).
  const seen = new Set<string>();
  return { cities: cs.filter((c) => (seen.has(c.name.toLowerCase()) ? false : (seen.add(c.name.toLowerCase()), true))), categories: cats.filter((c) => c.name.toLowerCase() !== "other") };
}

export async function demoRequestsList(o: { status?: string; demoId?: string } = {}) {
  const where: SQL[] = [];
  if (o.status && ["new", "contacted", "closed"].includes(o.status)) where.push(eq(demoRequests.status, o.status));
  if (o.demoId && /^[0-9a-f-]{36}$/.test(o.demoId)) where.push(eq(demoRequests.demoId, o.demoId));
  return db.select().from(demoRequests).where(where.length ? and(...where) : undefined).orderBy(desc(demoRequests.createdAt)).limit(500);
}

/* ── Checking what the owner types ── */

export function cleanServices(raw: unknown): { services: DemoService[] } | { error: string } {
  const list = Array.isArray(raw) ? raw : [];
  const out: DemoService[] = [];
  for (const r of list.slice(0, DEMO_LIMITS.services)) {
    const name = String((r as { name?: string })?.name ?? "").trim().slice(0, 80);
    const dollars = Number((r as { price?: string | number })?.price);
    const minutes = Math.round(Number((r as { minutes?: string | number })?.minutes) || 0);
    if (!name && !dollars) continue;
    if (!name) return { error: "Every service needs a name." };
    if (!Number.isFinite(dollars) || dollars < 1) return { error: `Give ${name} a price.` };
    const cents = Math.round(dollars * 100);
    if (cents > STUDENT_CAP_CENTS) return { error: `${name} is over the $${STUDENT_CAP_CENTS / 100} student price limit.` };
    out.push({ name, priceCents: cents, minutes: Math.min(Math.max(minutes || 30, 5), 600) });
  }
  if (!out.length) return { error: "Add at least one service with a price." };
  return { services: out };
}

export const cleanList = (raw: string, max: number, len = 40) => raw.split(/[,\n]/).map((s) => s.trim().slice(0, len)).filter(Boolean).slice(0, max);
/** A photo URL the admin uploaded through /api/blob (students/<their id>/demo/…), or one already on the profile. */
export function blobUrl(url: string) {
  try { const u = new URL(url); return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com"); } catch { return false; }
}

export { inArray };
