import Link from "next/link";
import { requirePro } from "@/lib/pro";
import { getSettings } from "@/lib/settings";
import { MAX_PRICE_CENTS } from "@/lib/pricing";
import { OFFER_LIMITS, offersFor, offerLink } from "@/lib/custom-offers";
import { partnerSides } from "@/lib/partner-booking";
import { abs } from "@/lib/public/site";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { CopyText } from "@/components/CopyText";
import { createCustomLink, cancelCustomLink } from "@/app/pro/custom-link-actions";

export const metadata = { title: "Custom booking links" };
export const dynamic = "force-dynamic";

const STATE: Record<string, [string, string]> = {
  open: ["ok", "Open — waiting for them to book"],
  booked: ["", "Booked"],
  expired: ["warn", "Expired"],
  cancelled: ["", "Turned off"],
};

/**
 * Custom booking links (2026-12-12, owner): build a one-off service for one person and send them a private link.
 * Student side = booked in the student app (verified students, $150 limit). Partners can also send a Partner page link
 * (anyone with an account, no limit). One booking per link.
 */
export default async function CustomLinks() {
  const { user } = await requirePro();
  const [sides, s, list] = await Promise.all([partnerSides(user.id), getSettings(), offersFor(user.id)]);
  const fee = Math.max(0, Number(s["fees.service_fee_cents"] ?? 500));
  const chooseSide = sides.partner && sides.bothSides;
  return (
    <div className="scr">
      <TopBar title="Custom booking links" back="/pro/business" />
      <div className="body">
        <div className="card small" style={{ gap: 6 }}>
          <span className="b">Make a service just for one person, then send them the link.</span>
          <span className="muted">Set the name, your price and how long it takes. They open the link, pick a time from your calendar and pay — the same way as any other booking. Each link books once and is never shown on your profile{sides.partner ? " or partner page" : ""}.</span>
        </div>

        <section className="card" style={{ gap: 12 }}>
          <span className="eyebrow">New custom link</span>
          <ActionForm action={createCustomLink} submitLabel="Make my link">
            {chooseSide ? (
              <div className="field">
                <label>Who is it for?</label>
                <label className="check"><input type="radio" name="side" value="student" defaultChecked /> A student — they book in the Nearest student app (verified students, up to {money(MAX_PRICE_CENTS)} with the booking fee)</label>
                <label className="check"><input type="radio" name="side" value="partner" /> Anyone — they book through my partner page (anyone 18+ with an account, no price limit)</label>
              </div>
            ) : sides.partnerOnly ? (
              <span className="xs muted">Booked through your partner page — anyone with an account, no price limit.</span>
            ) : (
              <span className="xs muted">Booked in the Nearest student app by a verified student — up to {money(MAX_PRICE_CENTS)} with the booking fee.</span>
            )}
            <div className="field"><label htmlFor="cl_name">Service name</label><input id="cl_name" name="name" required maxLength={OFFER_LIMITS.nameMax} placeholder="Prom updo with curls + flowers" /></div>
            <div className="field"><label htmlFor="cl_about">Details they&apos;ll see (optional)</label><textarea id="cl_about" name="about" rows={3} maxLength={OFFER_LIMITS.aboutMax} placeholder="What's included, what to bring, how to come prepared." /></div>
            <div className="grid2">
              <div className="field"><label htmlFor="cl_price">Your price ($)</label><input id="cl_price" name="price" inputMode="decimal" required placeholder="85" /></div>
              <div className="field"><label htmlFor="cl_min">How long (minutes)</label><input id="cl_min" name="duration" type="number" min={OFFER_LIMITS.minMin} max={OFFER_LIMITS.maxMin} step={15} required defaultValue={60} /></div>
            </div>
            <span className="xs muted">Your client pays your price + the {money(fee)} booking fee. If you travel, your travel fee is added when you go to them, like your other services.</span>
            <div className="grid2">
              <div className="field"><label htmlFor="cl_for">Note for you — who it&apos;s for (optional, private)</label><input id="cl_for" name="forName" maxLength={OFFER_LIMITS.forMax} placeholder="Jasmine — prom" /></div>
              <div className="field"><label htmlFor="cl_days">Link stays open for</label>
                <select id="cl_days" name="days" defaultValue="7">{OFFER_LIMITS.days.map((d) => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}</select>
              </div>
            </div>
            <label className="check"><input type="checkbox" name="adultsOnly" /> 18+ only</label>
          </ActionForm>
        </section>

        <section className="card" style={{ gap: 10 }}>
          <span className="eyebrow">My links</span>
          {list.length === 0 ? <span className="small muted">No custom links yet.</span> : list.map(({ o, state, booking }) => {
            const url = offerLink(abs("/"), o.token);
            return (
              <div key={o.id} className="col fsep" style={{ gap: 6, paddingBottom: 10 }}>
                <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
                  <span className="b">{o.name}{o.adultsOnly ? " (18+)" : ""}</span>
                  <span className={`tag ${STATE[state][0]}`}>{STATE[state][1]}</span>
                </div>
                <span className="xs muted">
                  {o.side === "partner" ? "Partner page" : "Student app"} · {money(o.priceCents)} to them ({money(o.proPriceCents)} yours) · {o.durationMin} min
                  {o.forName ? ` · for ${o.forName}` : ""}{state === "open" ? ` · open until ${fmtDate(o.expiresAt, { month: "short", day: "numeric" })}` : ""}
                </span>
                {booking && (
                  <Link className="link small" href={`/pro/appointments/${booking.id}`}>{booking.first} · {fmtDate(booking.startsAt, { weekday: "short", month: "short", day: "numeric" })} at {fmtTime(booking.startsAt)} — open the appointment</Link>
                )}
                {state === "open" && (
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <span className="xs" style={{ overflowWrap: "anywhere" }}>{url}</span>
                    <CopyText text={url} label="Copy link" />
                    <form action={cancelCustomLink}><input type="hidden" name="id" value={o.id} /><ConfirmSubmit label="Turn off" ask={`Turn off the link for ${o.name}? It can't be booked after this.`} /></form>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
