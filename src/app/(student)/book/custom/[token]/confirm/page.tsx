import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, professionalProfiles, cities } from "@/db";
import { requireVerifiedStudent } from "@/lib/student";
import { isAdult } from "@/lib/age";
import { liveProWhere } from "@/lib/search";
import { openSlots } from "@/lib/availability";
import { creditBalances } from "@/lib/credits";
import { planWithCard } from "@/lib/nearest-cards";
import { promoCap } from "@/lib/promo";
import { getSettings } from "@/lib/settings";
import { instantBooking } from "@/lib/instant-booking";
import { chicagoToUtc, fmtDate, fmtTime, money } from "@/lib/time";
import { offerByToken, offerProblem } from "@/lib/custom-offers";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { PriceBox, Terms } from "@/components/BookingTerms";
import { WherePicker } from "@/components/WherePicker";
import { Icon } from "@/components/Icon";
import { bookCustomOffer } from "@/app/book-actions";

export const metadata = { title: "Review your appointment" };
export const dynamic = "force-dynamic";

/** Custom booking link, student side: review and pay. Nearest Cards and invite rewards don't apply to custom links. */
export default async function CustomConfirm({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ day?: string; time?: string }> }) {
  const { user } = await requireVerifiedStudent();
  const { token } = await params;
  const { day = "", time = "" } = await searchParams;
  const o = await offerByToken(token);
  if (!o || o.side !== "student") notFound();
  if (await offerProblem(o, user.id)) redirect(`/book/custom/${o.token}`);
  if (o.adultsOnly && !isAdult(user.dateOfBirth)) redirect(`/book/custom/${o.token}`);
  const [pro] = await db.select().from(professionalProfiles).where(and(eq(professionalProfiles.userId, o.proId), ...liveProWhere(null, "all"))).limit(1);
  if (!pro) redirect(`/book/custom/${o.token}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(await openSlots(o.proId, o.durationMin, day)).includes(time)) redirect(`/book/custom/${o.token}?day=${day}`);
  const s = await getSettings();
  const price = o.priceCents;
  const deposit = Math.min(Number(s["appt.deposit_cents"]), price);
  const use = planWithCard(price, await creditBalances(user.id, o.proId), 0, promoCap({ priceCents: price, serviceFeeCents: o.serviceFeeCents, depositCents: deposit }));
  const starts = chicagoToUtc(day, time);
  const city = pro.cityId ? await db.query.cities.findFirst({ where: eq(cities.id, pro.cityId) }) : null;
  const travels = pro.serviceMode === "travel" || pro.serviceMode === "both" || !pro.addressLine;
  return (
    <div className="scr">
      <TopBar title="Review your appointment" back={`/book/custom/${o.token}?day=${day}`} />
      <div className="body">
        <div className="card">
          <div className="b">{o.name}</div><div className="small muted">{pro.businessName}</div>
          <hr className="hr" />
          <div className="row small"><Icon name="cal" size="s" /> {fmtDate(starts, { weekday: "long", month: "long", day: "numeric" })} • {fmtTime(starts)}</div>
          <div className="row small"><Icon name="clock" size="s" /> {o.durationMin} minutes</div>
          {!travels && <div className="row small top-a"><Icon name="pin" size="s" /><span>At the professional&apos;s place in {city?.name}. Address shared at 12:00 AM on your appointment day.</span></div>}
        </div>
        {travels && <div className="card small"><span>{pro.serviceMode === "both" && pro.addressLine ? `If they come to you, a ${money(pro.travelFeeCents ?? 3500)} travel fee is added to this price.` : `Includes a ${money(pro.travelFeeCents ?? 3500)} travel fee at checkout — your professional comes to you.`}</span></div>}
        {instantBooking() ? (
          <div className="card small"><span><span className="b">Pay now and you&apos;re booked.</span> Your appointment is confirmed as soon as your payment goes through. Your payment is held until after your appointment.</span></div>
        ) : (
          <div className="card small"><span><span className="b">Nothing is charged now.</span> Your request goes to the professional to confirm. Once they accept, you&apos;ll pay to lock in your appointment.</span></div>
        )}
        <span className="xs muted">Nearest Cards and invite rewards can&apos;t be used on a custom booking link.</span>
        <PriceBox price={price} fee={o.serviceFeeCents} deposit={deposit} pro={use.pro} general={use.general} charge={use.charge} />
        <Terms deposit={deposit} cutoffHours={Number(s["cancel.cutoff_hours"])} graceMin={Number(s["appt.grace_minutes"])} />
        <ActionForm action={bookCustomOffer} submitLabel={instantBooking() ? "Pay and book" : "Send booking request"}>
          <input type="hidden" name="token" value={o.token} />
          <input type="hidden" name="day" value={day} />
          <input type="hidden" name="time" value={time} />
          {travels && <WherePicker mode={pro.serviceMode === "both" && pro.addressLine ? "both" : "travel"} proCity={city?.name ?? ""} travelFee={pro.travelFeeCents ?? 3500} />}
          <label className="check"><input type="checkbox" name="agree" required />I agree to the booking &amp; cancellation terms</label>
        </ActionForm>
      </div>
    </div>
  );
}
