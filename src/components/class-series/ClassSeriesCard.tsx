import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { getSeries, upcomingDates, citySpots, proCityId, myHold, hairCategoryId, SERIES_SLUG } from "@/lib/class-series";
import { fmtTime } from "@/lib/time";

const STATUS: Record<string, string> = { held: "Your spot is held", ready: "You can sign up now", signed: "You're signed up" };

/**
 * The free class card that sits UNDER the Model Calls (student Model Calls, the browse page, the pro Model Calls page).
 * Whole photo + the small video tile (never cropped), seats left, and — for a signed-in pro — their city's First In spots.
 */
export async function ClassSeriesCard({ audience, userId, buttonLabel }: { audience: "student" | "pro" | "both"; userId?: string | null; buttonLabel?: string }) {
  const s = await getSeries(SERIES_SLUG);
  if (!s || s.status !== "published" || !s.showInModelCalls) return null;
  const dates = await upcomingDates(s.id);
  const next = dates[0];
  if (!next) return null;
  let city: Awaited<ReturnType<typeof citySpots>> | null = null;
  if (audience === "pro" && userId) {
    const cityId = await proCityId(userId);
    const cat = s.categoryId ?? (await hairCategoryId());
    if (cityId && cat) city = await citySpots(cityId, cat, userId);
  }
  const hold = userId ? await myHold(userId, s.id) : null;
  const status = hold && STATUS[hold.h.status] && hold.d.status === "open" ? STATUS[hold.h.status] : null;
  const href = `/${s.slug}`;
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="eyebrow">{audience === "pro" ? "Hands-on classes for professionals" : "Hands-on classes"}</span>
      <div className="card" style={{ padding: 0, gap: 0, overflow: "hidden" }}>
        {s.photos.length > 0 && <ModelCallGallery photos={s.photos} video={s.videoUrl} alt={`${s.title} — the finished look`} radius={0} ratio="4 / 3" />}
        <div className="col" style={{ gap: 10, padding: 14 }}>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <span className="col" style={{ gap: 2 }}>
              <span className="disp" style={{ fontSize: 22, lineHeight: 1.05 }}>{s.title}</span>
              <span className="small">Nearest{next.city ? <span className="muted"> • {next.city}</span> : null}</span>
            </span>
            <span className="b" style={{ fontSize: 18 }}>Free</span>
          </div>
          <div className="row small"><Icon name="cal" size="s" /> Every Sunday • {fmtTime(next.startsAt)}–{fmtTime(next.endsAt)}</div>
          <div className="chips">
            {status && <span className="tag ok">{status}</span>}
            {(audience === "pro" || audience === "both") && <span className="tag warn">{next.proLeft} of {next.proSeats} pro spots left · {next.startsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}</span>}
            {city && !city.mine && <span className={`tag ${city.left > 0 ? "warn" : "bad"}`}>{city.city}: {city.left > 0 ? `${city.left} of ${city.cap} spots left` : "full"}</span>}
            {(audience === "student" || audience === "both") && <span className="tag warn">{next.studentLeft} student spots left</span>}
            <span className="tag">Tools, materials &amp; hair provided</span>
          </div>
          <Link className="btn sm" href={href} style={{ width: "100%" }}>{status ? "See my class" : buttonLabel ?? "See the class"}</Link>
        </div>
      </div>
    </div>
  );
}

/** Account → My classes: their free class seat, if they have one. */
export async function MyClass({ userId }: { userId: string }) {
  const s = await getSeries(SERIES_SLUG);
  if (!s) return null;
  const h = await myHold(userId, s.id);
  if (!h || !STATUS[h.h.status] || h.d.status !== "open" || h.d.endsAt.getTime() < Date.now()) return null;
  return (
    <Link className={`card${h.h.status === "signed" ? " ok" : h.h.status === "ready" ? " warn" : ""}`} href={`/${s.slug}`} style={{ textDecoration: "none", color: "inherit", gap: 4 }}>
      <span className="eyebrow">My classes · {STATUS[h.h.status]}</span>
      <span className="b">{s.title}</span>
      <span className="xs muted">{h.d.startsAt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Chicago" })} · {fmtTime(h.d.startsAt)}</span>
      <span className="btn sm ghost" style={{ alignSelf: "flex-start" }}>See details</span>
    </Link>
  );
}
