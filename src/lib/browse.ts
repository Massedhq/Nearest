import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, professionalProfiles, partnerPages, cities, proServices, reviews, portfolioItems, modelCalls } from "@/db";
import { liveProWhere } from "./search";
import { STUDENT_SIDE_SQL, PARTNER_SIDE_SQL } from "./model-calls";
import { personName } from "./pro-name";

/**
 * Browse before signing up (2026-12-23, owner): the front page's two buttons open /browse — the professionals (and any
 * open Model Calls) like Explore, with NO prices. "student" = the pros students can book (student-side services only);
 * "public" = only pros with a live public profile (Nearest Partner page), their partner-side services. Booking needs an
 * account (student sign-up or the 18+ sign-up).
 */
export type BrowseWho = "student" | "public";
export const browseWho = (v: string | undefined): BrowseWho => (v === "public" ? "public" : "student");

const sideSvc = (who: BrowseWho) => (who === "student" ? sql`s.show_on <> 'partner' and s.price_cents <= 15000` : sql`s.show_on <> 'student'`);
const PUBLIC_PAGE = sql`exists (select 1 from ${partnerPages} pp where pp.user_id = ${professionalProfiles.userId} and pp.published and pp.paused_at is null)`;

export async function browsePros(who: BrowseWho) {
  const where = [...liveProWhere(null, "all", who === "public" ? { partnerPage: true } : {}), sql`exists (select 1 from ${proServices} s where s.user_id = ${professionalProfiles.userId} and s.active and ${sideSvc(who)})`];
  if (who === "public") where.push(PUBLIC_PAGE);
  const rows = await db.select({
    userId: professionalProfiles.userId,
    businessName: professionalProfiles.businessName,
    displayName: professionalProfiles.displayName,
    photoUrl: professionalProfiles.photoUrl,
    firstName: sql<string | null>`(select first_name from users where users.id = ${professionalProfiles.userId})`,
    lastName: sql<string | null>`(select last_name from users where users.id = ${professionalProfiles.userId})`,
    city: cities.name,
    services: sql<string[] | null>`(select array_agg(s.name order by s.sort, s.name) from ${proServices} s where s.user_id = ${professionalProfiles.userId} and s.active and ${sideSvc(who)})`,
    rating: sql<number | null>`(select round(avg(r.rating)::numeric, 1)::float from ${reviews} r where r.pro_id = ${professionalProfiles.userId} and not r.hidden)`,
    reviewCount: sql<number>`(select count(*)::int from ${reviews} r where r.pro_id = ${professionalProfiles.userId} and not r.hidden)`,
  }).from(professionalProfiles)
    .leftJoin(cities, eq(cities.id, professionalProfiles.cityId))
    .where(and(...where))
    .orderBy(desc(professionalProfiles.approvedAt))
    .limit(60);
  const photos = rows.length
    ? await db.select({ userId: portfolioItems.userId, url: portfolioItems.url }).from(portfolioItems)
      .where(and(inArray(portfolioItems.userId, rows.map((r) => r.userId)), eq(portfolioItems.kind, "image")))
      .orderBy(desc(portfolioItems.featured), asc(portfolioItems.sort))
    : [];
  return rows.map((r) => ({ ...r, name: personName(r.displayName, r.firstName, r.lastName), services: (r.services ?? []).slice(0, 6), photos: photos.filter((p) => p.userId === r.userId).slice(0, 3).map((p) => p.url) }));
}

export async function browseCalls(who: BrowseWho) {
  const where = [...liveProWhere(null, "all", who === "public" ? { partnerPage: true } : {}), who === "student" ? STUDENT_SIDE_SQL : PARTNER_SIDE_SQL,
    eq(modelCalls.status, "open"), gt(modelCalls.startsAt, new Date()), sql`${modelCalls.spotsTaken} < ${modelCalls.spots}`];
  if (who === "public") where.push(PUBLIC_PAGE);
  return db.select({ call: modelCalls, businessName: professionalProfiles.businessName, city: cities.name })
    .from(modelCalls)
    .innerJoin(professionalProfiles, eq(professionalProfiles.userId, modelCalls.userId))
    .leftJoin(cities, eq(cities.id, professionalProfiles.cityId))
    .where(and(...where))
    .orderBy(asc(modelCalls.startsAt))
    .limit(30);
}
