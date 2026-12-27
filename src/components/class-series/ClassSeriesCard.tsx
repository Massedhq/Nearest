import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { publishedSeries, seriesById, upcomingDates, citySpots, proCityId, myHold, myActiveHolds, hairCategoryId, classPath, checkinOf, titleFor, shownTo, type Series } from "@/lib/class-series";
import { fmtTime } from "@/lib/time";

const STATUS: Record<string, string> = { held: "Your spot is held", ready: "You can sign up now", waiver: "Waiting for the waiver", signed: "You're signed up", standby: "You're on standby" };

/** Does a pro see this class? Every pro when no categories/cities were picked; else they must match. */
async function proSees(s: Series, userId: string | null | undefined) {
  if (!userId) return true;
  if (s.cityIds && s.cityIds.length) {
    const c = await proCityId(userId);
    if (!c || !s.cityIds.includes(c)) return false;
  }
  if (!s.categoryIds.length) return true;
  const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from professional_profiles p where p.user_id = ${userId}::uuid and (
    p.slot_category_id in (${sql.join(s.categoryIds.map((c) => sql`${c}`), sql`, `)})
    or exists (select 1 from pro_services x where x.user_id = p.user_id and x.active and x.category_id in (${sql.join(s.categoryIds.map((c) => sql`${c}`), sql`, `)})))`);
  return Number(r.rows[0]?.n ?? 0) > 0;
}

/**
 * Free class cards that sit UNDER the Model Calls (student Model Calls, the browse page, the pro Model Calls page) —
 * one per published class. Whole photo + the small video tile (never cropped), seats left, and for a signed-in pro
 * their city's First In spots. `seriesId` = one class, for the owner's preview (shown even before it's live).
 */
export async function ClassSeriesCard({ audience, userId, buttonLabel, seriesId, seer }: { audience: "student" | "pro" | "both"; userId?: string | null; buttonLabel?: string; seriesId?: string; seer?: "student" | "nonstudent" }) {
  const list = seriesId ? [await seriesById(seriesId)].filter((x): x is Series => Boolean(x)) : (await publishedSeries()).filter((s) => s.showInModelCalls);
  const shown: Series[] = [];
  // Browsing sections only list model calls open to that section (eligibility); pros see every class.
  for (const s of list) if (seriesId || (audience === "pro" ? await proSees(s, userId) : !seer || shownTo(s, seer))) shown.push(s);
  if (!shown.length) return null;
  const cards = (await Promise.all(shown.map((s) => OneCard({ s, audience, userId, buttonLabel, preview: Boolean(seriesId) })))).filter(Boolean);
  if (!cards.length) return null;
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="eyebrow">{audience === "pro" ? "Hands-on classes for professionals" : audience === "student" ? "Complimentary model calls" : "Hands-on classes"}</span>
      {cards}
    </div>
  );
}

async function OneCard({ s, audience, userId, buttonLabel, preview }: { s: Series; audience: "student" | "pro" | "both"; userId?: string | null; buttonLabel?: string; preview: boolean }) {
  const dates = await upcomingDates(s.id);
  const next = dates[0];
  if (!next && !preview) return null;
  let city: Awaited<ReturnType<typeof citySpots>> | null = null;
  if (audience === "pro" && userId && !preview) {
    const cityId = await proCityId(userId);
    const cat = s.categoryId ?? s.categoryIds[0] ?? (await hairCategoryId());
    if (cityId && cat) city = await citySpots(cityId, cat, userId);
  }
  const hold = userId && !preview ? await myHold(userId, s.id) : null;
  const nm = titleFor(s, audience);
  const status = hold && STATUS[hold.h.status] && hold.d.status === "open" ? STATUS[hold.h.status] : null;
  return (
    <div key={s.id} className="card" style={{ padding: 0, gap: 0, overflow: "hidden" }}>
      {s.photos.length > 0 && <ModelCallGallery photos={s.photos} video={s.videoUrl} alt={`${nm} — the finished look`} radius={0} ratio="4 / 3" />}
      <div className="col" style={{ gap: 10, padding: 14 }}>
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <span className="col" style={{ gap: 2 }}>
            <span className="disp" style={{ fontSize: 22, lineHeight: 1.05 }}>{nm}</span>
            <span className="small">Nearest{next?.city ? <span className="muted"> • {next.city}</span> : null}</span>
          </span>
          <span className="b" style={{ fontSize: 18 }}>Free</span>
        </div>
        {next
          ? <div className="row small"><Icon name="cal" size="s" /> {dates.length > 1 ? `${dates.length} dates` : next.startsAt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Chicago" })} • check-in {fmtTime(checkinOf(next))} • class {fmtTime(next.startsAt)}</div>
          : <div className="row small muted"><Icon name="cal" size="s" /> Add a date to show it</div>}
        <div className="chips">
          {status && <span className="tag ok">{status}</span>}
          {next && <span className="tag warn">{next.proLeft} of {next.proSeats} pro spots left · {next.startsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}</span>}
          {city && !city.mine && <span className={`tag ${city.left > 0 ? "warn" : "bad"}`}>{city.city}: {city.left > 0 ? `${city.left} of ${city.cap} spots left` : "full"}</span>}
          {next && <span className="tag warn">{next.studentLeft} of {next.studentSeats} model spots left</span>}
          {s.sponsored && <span className="tag">{audience === "student" ? "Complimentary · hair & products included" : "Fully sponsored · everything provided"}</span>}
        </div>
        {preview ? <span className="btn sm" style={{ width: "100%", opacity: 0.8 }}>{buttonLabel ?? "See the class"}</span>
          : audience === "both" && !status
            ? <div className="row" style={{ gap: 8 }}>
                <Link className="btn sm" href={classPath(s, "student")} style={{ flex: 1 }}>Be a model</Link>
                <Link className="btn sm ghost" href={classPath(s, "pro")} style={{ flex: 1 }}>I&apos;m a professional</Link>
              </div>
            : <Link className="btn sm" href={classPath(s, hold?.h.side ?? (audience === "student" ? "student" : "pro"))} style={{ width: "100%" }}>{status ? "See my class" : buttonLabel ?? "See the class"}</Link>}
      </div>
    </div>
  );
}

/** Account → My classes: every free class seat they hold. */
export async function MyClass({ userId }: { userId: string }) {
  const rows = await myActiveHolds(userId);
  if (!rows.length) return null;
  return (
    <>
      {rows.map((h) => (
        <Link key={h.h.id} className={`card${h.h.status === "signed" ? " ok" : h.h.status === "ready" || h.h.status === "waiver" ? " warn" : ""}`} href={classPath(h.s, h.h.side)} style={{ textDecoration: "none", color: "inherit", gap: 4 }}>
          <span className="eyebrow">My classes · {STATUS[h.h.status]}</span>
          <span className="b">{titleFor(h.s, h.h.side)}</span>
          <span className="xs muted">{h.d.startsAt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Chicago" })} · check-in {fmtTime(checkinOf(h.d))}</span>
          <span className="btn sm ghost" style={{ alignSelf: "flex-start" }}>See details</span>
        </Link>
      ))}
    </>
  );
}
