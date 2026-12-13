import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, professionalProfiles } from "@/db";
import { requireVerifiedStudent } from "@/lib/student";
import { isAdult } from "@/lib/age";
import { liveProWhere } from "@/lib/search";
import { openSlots, nextDays } from "@/lib/availability";
import { getFlag } from "@/lib/settings";
import { label12, money } from "@/lib/time";
import { offerByToken, offerProblem } from "@/lib/custom-offers";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Choose a time" };
export const dynamic = "force-dynamic";

/** Custom booking link, student side (2026-12-12): pick a day and time from the professional's real calendar. */
export default async function CustomChooseTime({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ day?: string }> }) {
  const { user } = await requireVerifiedStudent();
  const { token } = await params;
  const o = await offerByToken(token);
  if (!o || o.side !== "student") notFound();
  const problem = await offerProblem(o, user.id);
  const [pro] = await db.select().from(professionalProfiles).where(and(eq(professionalProfiles.userId, o.proId), ...liveProWhere(null, "all"))).limit(1);
  const stop = problem === "booked-by-you" ? "You've already booked this. You'll find it in My bookings." : problem
    ?? (!pro ? "This professional isn't taking bookings right now." : o.adultsOnly && !isAdult(user.dateOfBirth) ? "This service is 18+ only. You must be 18 or older to book it." : null);
  if (stop || !pro) {
    return (
      <div className="scr"><TopBar title="Booking link" back="/bookings" /><div className="body" style={{ gap: 14 }}>
        <div className="card small">{stop}</div>
        <Link className="btn" href="/bookings">My bookings</Link>
      </div></div>
    );
  }
  const open = await getFlag("status.bookings");
  const days = nextDays(14);
  const sp = await searchParams;
  const day = days.includes(sp.day ?? "") ? sp.day! : days[0];
  const slots = open && day ? await openSlots(o.proId, o.durationMin, day) : [];
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  return (
    <div className="scr">
      <TopBar title="Choose your appointment" back={`/o/${o.token}`} />
      <div className="body">
        <div className="card"><div className="row between"><div><div className="b">{o.name}</div><div className="small muted">{pro.businessName} • {o.durationMin} min</div></div><span className="b">{money(o.priceCents)}</span></div>
          {o.about && <span className="xs muted" style={{ whiteSpace: "pre-wrap" }}>{o.about}</span>}</div>
        {!open && <div className="card warn small"><span>Booking is paused right now. Please check back soon.</span></div>}
        <div className="scrollx" style={{ marginRight: 0, overflowX: "auto" }}>
          {days.map((x) => (
            <Link key={x} scroll={false} href={`/book/custom/${o.token}?day=${x}`} className={`slot${x === day ? " on" : ""}`} style={{ flexDirection: "column", height: 64, gap: 0, minWidth: 58, textDecoration: "none" }}>
              <span className="xs">{d(x).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</span>
              <span style={{ fontSize: 18 }}>{d(x).getUTCDate()}</span>
            </Link>
          ))}
        </div>
        {day && <p className="disp" style={{ fontSize: 20, margin: 0 }}>{d(day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</p>}
        {slots.length ? (
          <div className="grid3">
            {slots.map((t) => <Link key={t} className="slot" href={`/book/custom/${o.token}/confirm?day=${day}&time=${t}`} style={{ textDecoration: "none" }}>{label12(t)}</Link>)}
          </div>
        ) : (
          open && <p className="small muted p">No open times this day. Try another date.</p>
        )}
        <div className="card small"><div className="row top-a"><Icon name="clock" /><span className="grow muted">Only times you can actually book are shown. Standard bookings need 24 hours&apos; notice. Same-day times come from the professional&apos;s Available Today openings and close at 12:00 PM.</span></div></div>
      </div>
    </div>
  );
}
