import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, cities } from "@/db";
import { PartnerBookShell, PS } from "@/components/PartnerBookShell";
import { ActionForm } from "@/components/ActionForm";
import { PriceBox, Terms } from "@/components/BookingTerms";
import { WherePicker } from "@/components/WherePicker";
import { Icon } from "@/components/Icon";
import { openSlots } from "@/lib/availability";
import { creditBalances } from "@/lib/credits";
import { planWithCard } from "@/lib/nearest-cards";
import { getSettings } from "@/lib/settings";
import { instantBooking } from "@/lib/instant-booking";
import { isAdult } from "@/lib/age";
import { chicagoToUtc, fmtDate, fmtTime, money } from "@/lib/time";
import { requirePartnerBooker } from "@/lib/customers";
import { partnerForBooking } from "@/lib/partner-booking";
import { offerByToken, offerProblem } from "@/lib/custom-offers";
import { bookCustomOffer } from "@/app/book-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review your appointment", robots: { index: false, follow: false } };

/** Custom booking link, partner side: review and pay. Not signed in → quick account (or sign in), then back here. */
export default async function PartnerCustomConfirm({ params, searchParams }: { params: Promise<{ slug: string; token: string }>; searchParams: Promise<{ day?: string; time?: string }> }) {
  const { slug, token } = await params;
  const { day = "", time = "" } = await searchParams;
  const x = await partnerForBooking(slug);
  if (!x) notFound();
  const o = await offerByToken(token);
  if (!o || o.side !== "partner" || o.proId !== x.pro.userId) notFound();
  const base = `${x.base}/custom/${o.token}`;
  const user = await requirePartnerBooker(x.r.p.slug!, `${base}/confirm?day=${day}&time=${time}`);
  if (await offerProblem(o, user.id)) redirect(base);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(await openSlots(o.proId, o.durationMin, day)).includes(time)) redirect(`${base}?day=${day}`);
  if (o.adultsOnly && !isAdult(user.dateOfBirth)) {
    return (
      <PartnerBookShell name={x.name} photo={x.pro.photoUrl} back={x.base}>
        <h2 style={PS.h1}>This service is 18+ only.</h2>
        <span style={PS.muted}>{o.name} can only be booked by someone 18 or older.</span>
      </PartnerBookShell>
    );
  }
  const s = await getSettings();
  const price = o.priceCents;
  const deposit = Math.min(Number(s["appt.deposit_cents"]), price);
  // Partner side: only the client's own credit (no cards, invite rewards or promotional credit).
  const use = planWithCard(price, { ...(await creditBalances(user.id, o.proId)), promo: 0 }, 0, 0);
  const starts = chicagoToUtc(day, time);
  const city = x.pro.cityId ? await db.query.cities.findFirst({ where: eq(cities.id, x.pro.cityId) }) : null;
  const travels = x.pro.serviceMode === "travel" || x.pro.serviceMode === "both" || !x.pro.addressLine;
  return (
    <PartnerBookShell name={x.name} photo={x.pro.photoUrl} back={`${base}?day=${day}`} step={3}>
      <h2 style={PS.h1}>{instantBooking() ? "Review & pay" : "Review your request"}</h2>
      <div className="col" style={{ gap: 12 }}>
        <div className="card">
          <div className="b">{o.name}</div><div className="small muted">{x.name}{x.pro.businessName && x.pro.businessName !== x.name ? ` • ${x.pro.businessName}` : ""}</div>
          <hr className="hr" />
          <div className="row small"><Icon name="cal" size="s" /> {fmtDate(starts, { weekday: "long", month: "long", day: "numeric" })} • {fmtTime(starts)}</div>
          <div className="row small"><Icon name="clock" size="s" /> {o.durationMin} minutes</div>
          {!travels && <div className="row small top-a"><Icon name="pin" size="s" /><span>At {x.name}&apos;s place in {city?.name}. Address shared at 12:00 AM on your appointment day.</span></div>}
        </div>
        {travels && <div className="card small"><span>{x.pro.serviceMode === "both" && x.pro.addressLine ? `If they come to you, a ${money(x.pro.travelFeeCents ?? 3500)} travel fee is added to this price.` : `Includes a ${money(x.pro.travelFeeCents ?? 3500)} travel fee at checkout — ${x.name} comes to you.`}</span></div>}
        {instantBooking() ? (
          <div className="card small"><span><span className="b">Pay now and you&apos;re booked.</span> Your appointment is confirmed as soon as your payment goes through. Your payment is held until after your appointment.</span></div>
        ) : (
          <div className="card small"><span><span className="b">Nothing is charged now.</span> Your request goes to {x.name} to confirm. Once they accept, you&apos;ll pay to lock in your appointment.</span></div>
        )}
        <PriceBox price={price} fee={o.serviceFeeCents} deposit={deposit} pro={use.pro} general={use.general} charge={use.charge} />
        <Terms deposit={deposit} cutoffHours={Number(s["cancel.cutoff_hours"])} graceMin={Number(s["appt.grace_minutes"])} />
        <ActionForm action={bookCustomOffer} submitLabel={instantBooking() ? "Pay and book" : "Send booking request"}>
          <input type="hidden" name="token" value={o.token} />
          <input type="hidden" name="day" value={day} />
          <input type="hidden" name="time" value={time} />
          {travels && <WherePicker mode={x.pro.serviceMode === "both" && x.pro.addressLine ? "both" : "travel"} proCity={city?.name ?? ""} travelFee={x.pro.travelFeeCents ?? 3500} />}
          <label className="check"><input type="checkbox" name="agree" required />I agree to the booking &amp; cancellation terms</label>
        </ActionForm>
      </div>
    </PartnerBookShell>
  );
}
