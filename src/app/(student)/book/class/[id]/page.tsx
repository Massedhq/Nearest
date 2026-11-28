import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, cities, classModels } from "@/db";
import { requireBooker } from "@/lib/student";
import { getSettings } from "@/lib/settings";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { depositFeeSplit } from "@/components/BookingTerms";
import { arrivalTimes, bookingFeeCents, classCounts, confirmClassCheckout, generalCredit, getClass, MODEL_MIN_AGE, modelAge, modelSpotsLeft, openToModels } from "@/lib/live-classes";
import { chicagoNow, fmtDate, fmtTime, money } from "@/lib/time";
import { bookClassModel } from "@/app/class-actions";

export const metadata = { title: "Book a model call" };
export const dynamic = "force-dynamic";

const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

/** Model side of a Model Call Class — reads like any Model Call (no class wording). 18+, final, paid to Nearest. */
export default async function BookClass({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; session_id?: string }> }) {
  const { user } = await requireBooker();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (sp.session_id && /^cs_[A-Za-z0-9_]+$/.test(sp.session_id)) await confirmClassCheckout(sp.session_id).catch(() => false);
  const c = await getClass(id);
  if (!c || c.status === "draft") notFound();
  const [mine, k, city, s, fee, credit] = await Promise.all([
    db.query.classModels.findFirst({ where: and(eq(classModels.classId, c.id), eq(classModels.userId, user.id)) }),
    classCounts(c.id),
    c.cityId ? db.query.cities.findFirst({ where: eq(cities.id, c.cityId), columns: { name: true } }) : null,
    getSettings(),
    bookingFeeCents(),
    generalCredit(user.id),
  ]);
  const booked = mine?.status === "paid";
  const left = modelSpotsLeft(k);
  const open = openToModels(c, k) && left > 0;
  const age = modelAge(user.dateOfBirth);
  const deposit = Number(s["appt.deposit_cents"] ?? 0);
  const today = dayOf(c.startsAt) === chicagoNow().date;
  const opts = [
    { key: "own", label: "Bring your own hair", note: c.ownHairNote, price: c.priceOwnCents },
    { key: "hair", label: "Hair included", note: "We bring the hair.", price: c.priceHairCents },
  ];
  return (
    <div className="scr">
      <TopBar title="Book a Model Call" back="/model-calls" />
      <div className="body">
        {sp.paid && booked && <div className="card ok small"><span className="b">You&apos;re booked.</span> We sent the details to your email.</div>}
        {sp.paid && !booked && mine?.status === "pending" && <div className="card small">Your payment is still processing — refresh in a moment.</div>}
        {c.status === "cancelled" && <div className="card warn small">This model call was cancelled.{mine?.status === "credited" ? ` ${money(mine.amountCents)} is back in your account as Nearest credit.` : ""}</div>}
        <ModelCallGallery photos={c.photos} video={null} alt={c.modelTitle} />
        <div className="card" style={{ gap: 8 }}>
          <span className="disp h2">{c.modelTitle}</span>
          <span className="small muted">Nearest{city?.name ? ` • ${city.name}` : ""}</span>
          <div className="row small"><Icon name="cal" size="s" /> {fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })}</div>
          <div className="row small"><Icon name="clock" size="s" /> About {c.serviceMinutes} minutes</div>
          {!booked && c.status === "published" && <div className="chips"><span className="tag warn">{left} spot{left === 1 ? "" : "s"} left</span><span className="tag">18+</span></div>}
        </div>
        {c.modelAbout && <div className="card" style={{ gap: 6 }}><span className="eyebrow">About</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.modelAbout}</p></div>}
        {(c.prepNote || c.bringNote) && (
          <div className="card" style={{ gap: 6 }}>
            <span className="eyebrow">Before you come</span>
            {c.prepNote && <span className="small" style={{ whiteSpace: "pre-wrap" }}>{c.prepNote}</span>}
            {c.bringNote && <span className="small" style={{ whiteSpace: "pre-wrap" }}>{c.bringNote}</span>}
          </div>
        )}
        <div className="card small" style={{ gap: 6 }}>
          <span className="eyebrow">Where</span>
          <span>{city?.name ?? "DFW"}{booked && today && c.place ? ` — ${c.place}` : ". The address shows here on the day of your appointment."}</span>
          <span className="muted">Photos and video may be taken.</span>
        </div>

        {booked ? (
          <div className="card ok" style={{ gap: 6 }}>
            <span className="b">You&apos;re booked</span>
            <span className="small">Arrive {fmtTime(mine!.arriveAt)} · {mine!.option === "hair" ? "Hair included" : "Bring your own hair"} · paid {money(mine!.amountCents)}</span>
            <span className="xs muted">Model call bookings are final — no cancellations or refunds. If Nearest cancels, the full amount comes back as Nearest credit.</span>
          </div>
        ) : !open ? (
          c.status === "published" ? <div className="card bad small"><span>This model call is full or no longer open.</span></div> : null
        ) : age != null && age < MODEL_MIN_AGE ? (
          <div className="card bad small"><span>Models for this one must be {MODEL_MIN_AGE} or older.</span></div>
        ) : (
          <ActionForm action={bookClassModel} submitLabel="Pay and claim this spot">
            <input type="hidden" name="classId" value={c.id} />
            <span className="eyebrow">Choose one</span>
            {opts.map((o, i) => {
              const sp2 = depositFeeSplit(o.price, deposit, Math.min(fee, o.price));
              return (
                <label key={o.key} className="card" style={{ gap: 6, cursor: "pointer" }}>
                  <span className="row between"><span className="row g8"><input type="radio" name="option" value={o.key} defaultChecked={i === 0} required /> <span className="b">{o.label}</span></span><span className="b">{money(o.price)}</span></span>
                  {o.note && <span className="xs muted">{o.note}</span>}
                  <span className="row between xs"><span>Service</span><span className="num">{money(sp2.service)}</span></span>
                  <span className="row between xs"><span>Deposit/Booking Fee</span><span className="num">{money(sp2.depositFee)}</span></span>
                </label>
              );
            })}
            <span className="xs muted">The Deposit/Booking Fee is part of the price, not extra.{credit > 0 ? ` Your ${money(credit)} Nearest credit is used first.` : ""}</span>
            <label className="field"><span>Arrival time</span>
              <select name="arrive" required defaultValue="">
                <option value="" disabled>Pick a time</option>
                {arrivalTimes(c).map((t) => <option key={t.toISOString()} value={t.toISOString()}>{fmtTime(t)}</option>)}
              </select>
            </label>
            <label className="check small"><input type="checkbox" name="agree" required /> I&apos;m {MODEL_MIN_AGE} or older. I understand photos and video may be taken and used by Nearest, and that model call bookings are final — no cancellations or refunds. If Nearest cancels, I get the full amount back as Nearest credit.</label>
          </ActionForm>
        )}
      </div>
    </div>
  );
}
