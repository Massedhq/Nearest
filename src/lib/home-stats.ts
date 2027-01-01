import "server-only";
import { cookies } from "next/headers";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, homeEvents } from "@/db";

/**
 * Home page analytics (2027-01-01). First-party only: a random visitor id in the nearest_home cookie, the design shown
 * (photo | classic, for A/B), visits and door picks. When that visitor creates an account, linkHomeSession puts their
 * user id on those rows, so the report can count completions, abandonment, referral sign-ups and first completed bookings.
 */
export const HOME_COOKIE = "nearest_home";
export const DOORS = ["student", "public", "pro"] as const;
export type Door = (typeof DOORS)[number];

export async function recordHomeEvent(sid: string, kind: "visit" | "pick", door: Door | null, variant: string) {
  await db.insert(homeEvents).values({ sid, kind, door, variant });
}

/** After an account is created: tie this browser's home page visits/picks to the new account (once). */
export async function linkHomeSession(userId: string) {
  try {
    const sid = (await cookies()).get(HOME_COOKIE)?.value;
    if (!sid || !/^[0-9a-f]{32}$/.test(sid)) return;
    await db.update(homeEvents).set({ userId }).where(and(eq(homeEvents.sid, sid), isNull(homeEvents.userId)));
  } catch { /* analytics never blocks sign-up */ }
}

export async function homeReport(days = 30) {
  const since = sql`now() - (${days} || ' days')::interval`;
  const rows = await db.execute(sql`
    with ev as (select * from home_events where created_at >= ${since}),
    visitors as (select variant, sid, max(user_id::text)::uuid as user_id,
                   bool_or(kind = 'pick') as picked, min(created_at) filter (where kind = 'pick') as picked_at
                 from ev group by variant, sid)
    select v.variant,
      count(*)::int as visitors,
      count(*) filter (where v.picked)::int as picked,
      count(*) filter (where v.user_id is not null)::int as registered,
      count(*) filter (where v.picked and v.user_id is null and v.picked_at < now() - interval '24 hours')::int as abandoned,
      count(*) filter (where v.user_id is not null and (u.referred_by_partner is not null or u.rep_id is not null
        or exists (select 1 from growth_referrals g where g.user_id = v.user_id)))::int as referred,
      count(*) filter (where v.user_id is not null and exists (select 1 from bookings b
        where (b.student_id = v.user_id or b.pro_id = v.user_id) and b.status = 'completed'))::int as booked
    from visitors v left join users u on u.id = v.user_id
    group by v.variant order by v.variant`);
  const picks = await db.execute(sql`
    select variant, door, count(distinct sid)::int as n from home_events
    where kind = 'pick' and created_at >= ${since} group by variant, door`);
  const visits = await db.execute(sql`select count(*)::int as n from home_events where kind = 'visit' and created_at >= ${since}`);
  return {
    byVariant: rows.rows as { variant: string; visitors: number; picked: number; registered: number; abandoned: number; referred: number; booked: number }[],
    picks: picks.rows as { variant: string; door: string; n: number }[],
    pageViews: (visits.rows[0] as { n: number } | undefined)?.n ?? 0,
  };
}
