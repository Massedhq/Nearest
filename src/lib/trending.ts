import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db, platformSettings, trendingStyles, professionalProfiles, proServices, portfolioItems, bookings, cities, categories, users, partnerPages } from "@/db";
import { liveProWhere } from "./search";
import { personName } from "./pro-name";

/*
 * Trending styles (2026-12-29, owner). Two kinds side by side in one moving strip:
 *  - "booked": the services booked most in the last 7 days (confirmed or completed), counted live — nothing stored.
 *  - "social": styles the main owner adds from Instagram / TikTok / Pinterest / Facebook (trending_styles).
 * Photos are only professionals' own work (service photo or portfolio) or the owner's upload — never a client photo.
 */

export const SOURCES = { instagram: "Instagram", tiktok: "TikTok", pinterest: "Pinterest", facebook: "Facebook", other: "social media" } as const;
export type Source = keyof typeof SOURCES;
export const isSource = (s: string): s is Source => s in SOURCES;
export const trendLabel = (s: string) => `Trending on ${SOURCES[(isSource(s) ? s : "other") as Source]}`;

export const DAYS = 7;
export const MIN_BOOKINGS = 2; // a booked style shows once it has at least this many bookings in the week
export const MAX_BOOKED = 10;
export const MAX_SOCIAL = 10;

export type TrendPro = { id: string; name: string; business: string | null; photo: string | null; city: string | null; slug: string | null };
export type TrendItem = {
  key: string;
  kind: "booked" | "social";
  title: string;
  category: string | null;
  photo: string;
  count: number; // bookings this week (booked only)
  rising: boolean;
  risePct: number | null;
  source: string | null; // social only
  pros: TrendPro[];
};

/** "Set + Rhinestones" → "Set" (add-ons are added to the booking's service name). */
const baseName = (n: string) => n.split(" + ")[0].trim();
const norm = (n: string) => baseName(n).toLowerCase().replace(/\s+/g, " ");

type Side = "student" | "public";

/** Live pros on that side with their active services (one query), used to match styles to professionals. */
async function livePros(side: Side) {
  const where = [...liveProWhere(null, "all", side === "public" ? { partnerPage: true } : {})];
  if (side === "public") where.push(sql`exists (select 1 from ${partnerPages} pp where pp.user_id = ${professionalProfiles.userId} and pp.published and pp.paused_at is null)`);
  const svcSide = side === "student" ? sql`s.show_on <> 'partner' and s.price_cents <= 15000` : sql`s.show_on <> 'student'`;
  const rows = await db.select({
    id: professionalProfiles.userId,
    business: professionalProfiles.businessName,
    displayName: professionalProfiles.displayName,
    first: users.firstName,
    last: users.lastName,
    photo: professionalProfiles.photoUrl,
    slug: professionalProfiles.slug,
    city: cities.name,
    rating: sql<number | null>`(select avg(r.rating)::float from reviews r where r.pro_id = ${professionalProfiles.userId} and not r.hidden)`,
    services: sql<{ name: string; cat: number; photo: string | null }[] | null>`(select json_agg(json_build_object('name', s.name, 'cat', s.category_id, 'photo', s.photo_url)) from ${proServices} s where s.user_id = ${professionalProfiles.userId} and s.active and ${svcSide})`,
  }).from(professionalProfiles)
    .innerJoin(users, eq(users.id, professionalProfiles.userId))
    .leftJoin(cities, eq(cities.id, professionalProfiles.cityId))
    .where(and(...where))
    .limit(500);
  return rows.filter((r) => (r.services ?? []).length > 0);
}

function proCard(r: Awaited<ReturnType<typeof livePros>>[number]): TrendPro {
  return { id: r.id, name: personName(r.displayName, r.first, r.last), business: r.business, photo: r.photo, city: r.city, slug: r.slug };
}
const byRating = (a: { rating: number | null }, b: { rating: number | null }) => (b.rating ?? 0) - (a.rating ?? 0);

/** The strip: booked styles and the owner's social picks mixed together (a social pick every second slot). */
export async function trendingFor(side: Side): Promise<TrendItem[]> {
  const [pros, social, cats] = await Promise.all([livePros(side), activeSocial(), db.select({ id: categories.id, name: categories.name }).from(categories)]);
  const catName = (id: number | null | undefined) => cats.find((c) => c.id === id)?.name ?? null;
  const liveIds = pros.map((p) => p.id);

  // Booked this week vs the week before, by base service name, only with pros who are live on this side.
  const booked: TrendItem[] = [];
  if (liveIds.length) {
    const channel = side === "student" ? "student" : "partner";
    const rows = await db.select({
      name: bookings.serviceName,
      proId: bookings.proId,
      week: sql<number>`(case when ${bookings.createdAt} > now() - interval '7 days' then 1 else 0 end)::int`,
    }).from(bookings)
      .where(and(inArray(bookings.status, ["confirmed", "completed"]), eq(bookings.channel, channel), isNull(bookings.modelCallId), inArray(bookings.proId, liveIds), gt(bookings.createdAt, sql`now() - interval '14 days'`)));
    const tally = new Map<string, { title: string; now: number; before: number }>();
    for (const r of rows) {
      const k = norm(r.name);
      const t = tally.get(k) ?? { title: baseName(r.name), now: 0, before: 0 };
      if (r.week) t.now++; else t.before++;
      tally.set(k, t);
    }
    const top = [...tally.entries()].filter(([, t]) => t.now >= MIN_BOOKINGS).sort((a, b) => b[1].now - a[1].now).slice(0, MAX_BOOKED * 2);
    for (const [k, t] of top) {
      const doing = pros.filter((p) => (p.services ?? []).some((s) => norm(s.name) === k)).sort(byRating);
      if (!doing.length) continue;
      // Photo: a professional's own service photo for this style, else their first portfolio photo.
      let photo = doing.flatMap((p) => (p.services ?? []).filter((s) => norm(s.name) === k && s.photo).map((s) => s.photo!))[0] ?? null;
      if (!photo) {
        const [pi] = await db.select({ url: portfolioItems.url }).from(portfolioItems)
          .where(and(inArray(portfolioItems.userId, doing.map((d) => d.id)), eq(portfolioItems.kind, "image")))
          .orderBy(desc(portfolioItems.featured), asc(portfolioItems.sort)).limit(1);
        photo = pi?.url ?? null;
      }
      if (!photo) continue;
      const cat = (doing[0].services ?? []).find((s) => norm(s.name) === k)?.cat;
      const risePct = t.before > 0 ? Math.round(((t.now - t.before) / t.before) * 100) : null;
      booked.push({
        key: `b:${k}`, kind: "booked", title: t.title, category: catName(cat), photo, count: t.now,
        rising: t.before === 0 ? t.now >= 3 : t.now >= t.before * 1.25, risePct,
        source: null, pros: doing.slice(0, 6).map(proCard),
      });
      if (booked.length >= MAX_BOOKED) break;
    }
  }

  const socialItems: TrendItem[] = social.map((s) => {
    const doing = pros.filter((p) => s.categoryId == null || (p.services ?? []).some((x) => x.cat === s.categoryId)).sort(byRating);
    return { key: `s:${s.id}`, kind: "social", title: s.title, category: catName(s.categoryId), photo: s.photoUrl, count: 0, rising: false, risePct: null, source: s.source, pros: doing.slice(0, 6).map(proCard) };
  });

  // Mix: booked, social, booked, social… then whatever is left.
  const out: TrendItem[] = [];
  const max = Math.max(booked.length, socialItems.length);
  for (let i = 0; i < max; i++) {
    if (booked[i]) out.push(booked[i]);
    if (socialItems[i]) out.push(socialItems[i]);
  }
  return out;
}

/** Social picks that are on and not past their "Show until" day. */
export async function activeSocial() {
  return db.select().from(trendingStyles)
    .where(and(eq(trendingStyles.active, true), or(isNull(trendingStyles.showUntil), gt(trendingStyles.showUntil, new Date()))))
    .orderBy(asc(trendingStyles.sort), desc(trendingStyles.createdAt))
    .limit(MAX_SOCIAL);
}

/** Admin list: every social pick, newest first, with whether it's showing right now. */
export async function allSocial() {
  const rows = await db.select({ s: trendingStyles, category: categories.name }).from(trendingStyles)
    .leftJoin(categories, eq(categories.id, trendingStyles.categoryId))
    .orderBy(desc(trendingStyles.createdAt));
  const now = Date.now();
  return rows.map((r) => ({ ...r.s, category: r.category, showing: r.s.active && (!r.s.showUntil || r.s.showUntil.getTime() > now) }));
}

/** The owner's form: checks before saving. */
export function styleProblem(v: { title: string; photoUrl: string; source: string; permission: boolean; postUrl: string | null }) {
  if (v.title.length < 2) return "Give the style a name.";
  if (!/^https:\/\/[^\s]+$/.test(v.photoUrl)) return "Add the photo.";
  if (!isSource(v.source)) return "Pick where it's trending.";
  if (v.postUrl && !/^https?:\/\/[^\s]+$/.test(v.postUrl)) return "The link to the post doesn't look right — paste the whole link, or leave it empty.";
  if (!v.permission) return "Tick the box to confirm you have permission to use this photo.";
  return null;
}

/* The owner's switch: show or hide the whole strip (platform_settings "trending.on", default on). */
export const STRIP_KEY = "trending.on";
export async function stripOn() {
  const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, STRIP_KEY) });
  return r ? r.value !== false : true;
}
