import Link from "next/link";
import { notFound } from "next/navigation";
import { PartnerBookShell, PS } from "@/components/PartnerBookShell";
import { openSlots, nextDays } from "@/lib/availability";
import { getFlag } from "@/lib/settings";
import { label12, money } from "@/lib/time";
import { partnerForBooking } from "@/lib/partner-booking";
import { offerByToken, offerProblem } from "@/lib/custom-offers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your booking link", robots: { index: false, follow: false } };

/** Custom booking link, partner side (2026-12-12): the service made for this person + a day and time. Sign-in comes at review. */
export default async function PartnerCustomTime({ params, searchParams }: { params: Promise<{ slug: string; token: string }>; searchParams: Promise<{ day?: string }> }) {
  const { slug, token } = await params;
  const x = await partnerForBooking(slug);
  if (!x) notFound();
  const o = await offerByToken(token);
  if (!o || o.side !== "partner" || o.proId !== x.pro.userId) notFound();
  const problem = await offerProblem(o, null);
  const open = await getFlag("status.bookings");
  const days = nextDays(14);
  const sp = await searchParams;
  const day = days.includes(sp.day ?? "") ? sp.day! : days[0];
  const slots = !problem && open && day ? await openSlots(o.proId, o.durationMin, day) : [];
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const base = `${x.base}/custom/${o.token}`;
  return (
    <PartnerBookShell name={x.name} photo={x.pro.photoUrl} back={x.base} step={2}>
      <span style={PS.eyebrow}>Made just for you</span>
      <div style={PS.card}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ fontSize: 15 }}>{o.name}{o.adultsOnly ? " (18+)" : ""}</b><b>{money(o.priceCents)}</b></div>
        <span style={PS.muted}>{o.durationMin} min</span>
        {o.about && <span style={{ ...PS.muted, whiteSpace: "pre-wrap" }}>{o.about}</span>}
      </div>
      {problem ? (
        <div style={{ ...PS.card, borderColor: "#7A5A2E" }}><span style={{ fontSize: 13 }}>{problem}</span></div>
      ) : (
        <>
          <h2 style={PS.h1}>Pick a day &amp; time</h2>
          {!open && <div style={{ ...PS.card, borderColor: "#7A5A2E" }}><span style={{ fontSize: 13 }}>Booking is paused right now. Please check back soon.</span></div>}
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
            {days.map((v) => (
              <Link key={v} scroll={false} href={`${base}?day=${v}`} style={{ ...PS.choice(v === day), minWidth: 58, flex: "none" }}>
                <span style={{ fontSize: 11 }}>{d(v).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</span>
                <span style={{ fontSize: 18 }}>{d(v).getUTCDate()}</span>
              </Link>
            ))}
          </div>
          {day && <span style={{ fontFamily: "var(--font-display), Georgia, serif", fontSize: 20 }}>{d(day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</span>}
          {slots.length ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
              {slots.map((t) => <Link key={t} href={`${base}/confirm?day=${day}&time=${t}`} style={PS.choice(false)}>{label12(t)}</Link>)}
            </div>
          ) : (
            open && <span style={PS.muted}>No open times this day. Try another date.</span>
          )}
          <span style={PS.muted}>Only times {x.name} is actually open show here.</span>
        </>
      )}
    </PartnerBookShell>
  );
}
