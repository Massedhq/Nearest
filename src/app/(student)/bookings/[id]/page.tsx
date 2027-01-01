import { notFound, redirect } from "next/navigation";
import { depositFeeSplit, DepositFeeNote } from "@/components/BookingTerms";
import { and, eq } from "drizzle-orm";
import { db, bookings, professionalProfiles } from "@/db";
import { bookingAccess } from "@/lib/booking-access";
import { WrongAccount } from "@/components/WrongAccount";
import { requireBooker } from "@/lib/student";
import { bookingCode, confirmFromCheckout, expireStaleHolds, syncCheckout } from "@/lib/bookings";
import { cancelBookingRequest } from "@/app/book-actions";
import { getSettings } from "@/lib/settings";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { ShareProButton } from "@/components/ShareProButton";
import { ensureProSlug, proLink } from "@/lib/connections";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { cancelMyBooking, resumePayment, abandonBooking, payAcceptedBooking } from "@/app/book-actions";
import { NearestCardForm } from "@/components/NearestCardForm";
import { chooseBookingCard } from "@/app/card-actions";
import { usableCards, cardLabel, cardWorth } from "@/lib/nearest-cards";
import Link from "next/link";
import { addressUnlocked, checkinOpen, finishOpen } from "@/lib/appointment";
import { studentCheckIn } from "@/app/day-actions";
import { LocateForm } from "@/components/LocateButton";
import { RequiredPhoto } from "@/components/RequiredPhoto";
import { setReviewMediaConsent } from "@/app/review-media-consent-actions";

export const metadata = { title: "Appointment" };

export default async function Booking({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ session_id?: string; cancelled?: string; booked?: string }> }) {
  const { id } = await params;
  // Opened from an email in a browser signed in to another account? Say so instead of a 404 (2026-12-13).
  const access = await bookingAccess(id, `/bookings/${id}`);
  if ("other" in access) return <WrongAccount email={access.other} path={`/bookings/${id}`} />;
  if ("missing" in access) notFound();
  const { user } = await requireBooker();
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  // Coming back from Stripe: confirm right away (the webhook does the same in the background).
  if (sp.session_id) {
    try { await confirmFromCheckout(sp.session_id); } catch (e) { console.error(e); }
  }
  await expireStaleHolds();
  const row = (await db.select({ b: bookings, pro: professionalProfiles.businessName }).from(bookings)
    .innerJoin(professionalProfiles, eq(professionalProfiles.userId, bookings.proId))
    .where(and(eq(bookings.id, id), eq(bookings.studentId, user.id))).limit(1))[0];
  if (!row) notFound();
  // Ask Stripe directly whether this was paid (Cash App can finish after the page closed, 2026-12-12) — never show
  // "Payment isn't finished" for money Stripe already has.
  const pay = row.b.status === "pending_payment" ? await syncCheckout(row.b) : null;
  if (pay?.state === "paid") redirect(`/bookings/${row.b.id}?booked=1`);
  const processing = pay?.state === "processing";
  const { b, pro } = row;
  const consent = await (await import("@/lib/consent")).consentStatus(b);
  const shareLink = proLink((await ensureProSlug(b.proId)) ?? b.proId);
  const s = await getSettings();
  const autoAt = await (await import("@/lib/review-share")).autoApproveAt(b);
  const total = b.chargedCents + b.creditProCents + b.creditGeneralCents;
  const canPickCard = ["requested", "pending_payment"].includes(b.status) && !b.bundleId;
  // Cards are honored by the professional: only cards this pro takes are offered (a Free Card only on their free service).
  const { cardProblem } = await import("@/lib/promo");
  const myCards = canPickCard
    ? (await Promise.all((await usableCards(user.id, b.id)).map(async (x) => ((await cardProblem(x.c.id, b.proId, b.serviceId, { modelCall: Boolean(b.modelCallId), bookingId: b.id })) ? null : x)))).filter((x): x is NonNullable<typeof x> => Boolean(x))
    : [];
  const hoursAway = (b.startsAt.getTime() - Date.now()) / 3600000;
  const early = hoursAway >= Number(s["cancel.cutoff_hours"]);
  const started = hoursAway <= 0;
  void started;
  const justBooked = (sp.session_id || sp.booked) && b.status === "confirmed";

  return (
    <div className="scr">
      <TopBar title="Appointment" back="/bookings" />
      <div className="body">
        {justBooked && (
          <div className="card ok" style={{ alignItems: "center", textAlign: "center", padding: 22 }}>
            <Icon name="check" size="xl" /><span className="disp h2">You&apos;re Booked</span><span className="small muted">Your payment is held until you release it.</span>
          </div>
        )}
        {processing && (
          <div className="card ok small" style={{ gap: 4 }}>
            <meta httpEquiv="refresh" content="5" />
            <span className="b">Payment received — finishing up</span>
            <span>Stripe has your payment and is confirming it. This page updates on its own. You don&apos;t need to pay again.</span>
          </div>
        )}
        {b.status === "pending_payment" && !processing && (b.isRequest && b.respondedAt
          ? <div className="card ok small" style={{ gap: 4 }}><span className="b">Accepted! Complete payment to confirm.</span><span>{pro} accepted your request. Pay {money(b.chargedCents)}{b.holdExpiresAt ? ` by ${fmtDate(b.holdExpiresAt, { weekday: "short", month: "short", day: "numeric" })} at ${fmtTime(b.holdExpiresAt)}` : ""} to confirm your appointment — after that the time is released.</span></div>
          : <div className="card warn small"><span>Payment isn&apos;t finished, so this isn&apos;t booked yet and you haven&apos;t been charged. Finish paying to keep this time, or cancel to let it go.</span></div>)}
        {b.status === "requested" && (
          <div className="card warn" style={{ gap: 6 }}>
            <span className="b">Booking Request Sent</span>
            <span className="small">Your requested appointment has been sent to the professional for confirmation. Nothing is charged now — once they accept, you&apos;ll pay to confirm. We&apos;ll let you know as soon as they do.</span>
            <form action={cancelBookingRequest}><input type="hidden" name="id" value={b.id} /><button className="link xs" type="submit">Cancel this request</button></form>
          </div>
        )}
        {b.status === "expired" && b.isRequest && b.requestExpiresAt && <div className="card small"><span>The professional couldn&apos;t confirm this request in time, so it wasn&apos;t booked and you weren&apos;t charged.</span><Link className="btn sm" href="/home" style={{ alignSelf: "flex-start" }}>Back to Explore</Link></div>}
        {b.status === "cancelled_pro" && b.isRequest && <div className="card small"><span>This request wasn&apos;t confirmed, and you weren&apos;t charged.</span><Link className="btn sm" href="/home" style={{ alignSelf: "flex-start" }}>Find another time</Link></div>}
        {b.status === "expired" && !(b.isRequest && b.requestExpiresAt) && <div className="card small"><span>This wasn&apos;t booked — payment was never finished, and you weren&apos;t charged.</span><Link className="btn sm" href="/home" style={{ alignSelf: "flex-start" }}>Back to Explore</Link></div>}
        <div className="row"><span className={`tag ${b.status === "confirmed" ? "ok" : b.status.startsWith("cancelled") ? "bad" : b.status === "requested" ? "warn" : ""}`}>{b.status === "requested" ? "Pending professional approval" : b.status === "pending_payment" && b.isRequest && b.respondedAt ? "Accepted — pay to confirm" : b.status.replace("_", " ")}</span><span className="xs muted">Booking #{bookingCode(b.number)}</span></div>
        <div className="row between" style={{ gap: 10 }}>
          <h1 className="disp h2">{b.serviceName} with {pro}</h1>
          <ShareProButton proId={b.proId} proName={pro ?? "This professional"} link={shareLink} compact />
        </div>
        <div className="card">
          <div className="row"><Icon name="cal" /><div className="grow"><div className="b">{fmtDate(b.startsAt, { weekday: "long", month: "long", day: "numeric" })}</div><div className="small muted">{fmtTime(b.startsAt)} – {fmtTime(b.endsAt)}</div></div></div>
          <hr className="hr" />
          {addressUnlocked(b) || b.locationType === "student" ? (
            <div className="row top-a"><Icon name="pin" /><div className="grow"><div className="b">{b.locationType === "student" ? "At your place" : "Address unlocked"}</div>{b.locationType === "pro" && <div className="xs muted">Showing since 12:00 AM on {fmtDate(b.startsAt, { weekday: "short", month: "short", day: "numeric" })}</div>}<div className="small">{b.locationAddress ?? "Your professional will message you the address."}</div>
              {b.locationAddress && b.locationType === "pro" && <a className="link small" href={`https://maps.google.com/?q=${encodeURIComponent(b.locationAddress)}`} target="_blank" rel="noreferrer">Get directions</a>}</div></div>
          ) : (
            <div className="row"><Icon name="lock" /><div className="grow"><div className="b">Address locked</div><div className="small muted">Unlocks at 12:00 AM on {fmtDate(b.startsAt, { weekday: "short", month: "short", day: "numeric" })} (your appointment day). Only you will see it.</div></div></div>
          )}
        </div>
        <div className="card">
          {b.balanceDueCents > 0 ? (<>
            <div className="row between"><span>Service <span className="muted small">(remaining balance — pay at your appointment)</span></span><span className="num">{money(b.balanceDueCents)}</span></div>
            {b.travelFeeCents > 0 && <div className="row between"><span>Travel fee</span><span className="num">{money(b.travelFeeCents)}</span></div>}
            <div className="row between"><span>Deposit/Booking Fee</span><span className="num">{money(b.priceCents - b.travelFeeCents)}</span></div>
          </>) : (() => { const sp = depositFeeSplit(b.priceCents, b.depositCents, b.serviceFeeCents, b.travelFeeCents); return (<>
            {sp.service > 0 && <div className="row between"><span>Service</span><span className="num">{money(sp.service)}</span></div>}
            {sp.travel > 0 && <div className="row between"><span>Travel fee</span><span className="num">{money(sp.travel)}</span></div>}
            <div className="row between"><span>Deposit/Booking Fee</span><span className="num">{money(sp.depositFee)}</span></div>
          </>); })()}
          {b.cardCents > 0 && <div className="row between small" style={{ color: "#8FD3A8" }}><span>Nearest Card</span><span className="num">−{money(b.cardCents)}</span></div>}
          {b.creditProCents + b.creditGeneralCents - b.cardCents > 0 && <div className="row between small muted"><span>Paid with credit</span><span className="num">{money(b.creditProCents + b.creditGeneralCents - b.cardCents)}</span></div>}
          <div className="row between small muted"><span>Paid by card</span><span className="num">{money(b.chargedCents)}</span></div>
          {b.balanceDueCents === 0 && <DepositFeeNote deposit={b.depositCents} fee={b.serviceFeeCents} />}
          <div className="row between small muted"><span>{b.status === "completed" ? "Released to your professional" : b.status === "requested" ? "Nothing charged yet — you pay after the professional accepts" : "Held until you release it"}</span><Icon name={b.status === "completed" ? "check" : "lock"} size="s" /></div>
        </div>

        {canPickCard && (
          <div className="card" style={{ gap: 10 }}>
            <span className="b small">Use a GRANTED voucher or Nearest Card on this booking?</span>
            {myCards.length > 0 ? (
              <div className="col" style={{ gap: 8 }}>
                <form action={chooseBookingCard}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="cardId" value="" /><button className={`chip${!b.cardId ? " on" : ""}`} type="submit" style={{ width: "100%" }}>Don&apos;t use a card</button></form>
                {myCards.map((x) => (
                  <form key={x.c.id} action={chooseBookingCard}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="cardId" value={x.c.id} />
                    <button className={`chip${b.cardId === x.c.id ? " on" : ""}`} type="submit" style={{ width: "100%" }}>{cardLabel(x.b.kind, !!x.b.sharedNumber, x.b.purpose)} •••• {x.c.number.slice(-4)} — {cardWorth(x.b.kind, x.b.amountCents)}</button>
                  </form>
                ))}
                <span className="xs muted">Only the card you choose is used, and only on this booking. It covers the service — the Deposit/Booking Fee is still paid. One card per booking; any value it doesn&apos;t cover here isn&apos;t kept.</span>
              </div>
            ) : <span className="xs muted">No Nearest Card on your account can be used with this professional.</span>}
            <details style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <summary className="link small" style={{ cursor: "pointer" }}>Add a Nearest Card</summary>
              <NearestCardForm back={`/bookings/${b.id}`} label="Save card to my account" />
            </details>
          </div>
        )}

        {b.status === "pending_payment" && !processing && (
          <div className="col" style={{ gap: 10 }}>
            {b.isRequest && b.respondedAt
              ? <form action={payAcceptedBooking}><input type="hidden" name="id" value={b.id} /><button className="btn" type="submit" style={{ width: "100%" }}>Pay {money(b.chargedCents)} and confirm</button></form>
              : <form action={resumePayment}><input type="hidden" name="id" value={b.id} /><button className="btn" type="submit" style={{ width: "100%" }}>Finish payment</button></form>}
            <form action={abandonBooking}><input type="hidden" name="id" value={b.id} /><button className="btn ghost" type="submit" style={{ width: "100%" }}>Cancel — don&apos;t book</button></form>
            <Link className="link small" href="/home" style={{ textAlign: "center" }}>Back to Explore</Link>
          </div>
        )}

        {b.status === "confirmed" && (
          <Link className="btn ghost" href={`/bookings/${b.id}/messages`}><Icon name="msg" /> Message {pro}</Link>
        )}

        {consent.items.length > 0 && ["requested", "pending_payment", "confirmed"].includes(b.status) && !b.finishedAt && consent.items.map(({ form: f, response: r }) => (
          r?.status === "signed" ? (
            <div key={f.id} className="card row" style={{ justifyContent: "space-between", gap: 10 }}>
              <span className="small"><b>{f.title}</b><br /><span className="muted">Signed{r.signer === "guardian" ? " by your parent or guardian" : ""}</span></span>
              <span className="tag ok">Form signed</span>
            </div>
          ) : (
            <div key={f.id} className="card" style={{ gap: 8, borderColor: "#C98A1F" }}>
              <span className="row" style={{ justifyContent: "space-between", gap: 10 }}><b className="small">Sign your consent form before check-in</b><span className="tag warn">Form needed</span></span>
              <span className="small muted">{pro} needs a few health answers to do your {b.serviceName.split(" + ")[0]} safely. It takes about 2 minutes. Only {pro} and Nearest see your answers.{r?.status === "pending_guardian" ? " We emailed your parent or guardian — waiting for their signature." : ""}</span>
              <Link className="btn" href={`/bookings/${b.id}/consent/${f.id}`}>{r?.status === "pending_guardian" ? "See the form status" : "Fill out my form"}</Link>
            </div>
          )
        ))}

        {b.status === "confirmed" && checkinOpen(b) && !b.checkedInAt && b.locationType === "pro" && !consent.done && (
          <div className="card" style={{ alignItems: "center", textAlign: "center", padding: 22 }}>
            <span className="disp h2">Check in</span>
            <span className="small muted">Opens once your consent form is signed.</span>
          </div>
        )}

        {b.status === "confirmed" && checkinOpen(b) && !b.checkedInAt && b.locationType === "pro" && consent.done && (
          <div className="card" style={{ alignItems: "center", textAlign: "center", padding: 22 }}>
            <span className="disp h2">You&apos;re here?</span>
            <span className="small muted">Take your check-in photo, then check in. We&apos;ll confirm you&apos;re at the appointment location.</span>
            <LocateForm action={studentCheckIn} label="CHECK IN" big>
              <input type="hidden" name="id" value={b.id} />
              <RequiredPhoto userId={user.id} folder="checkin" name="checkinPhoto" label="Check-in photo" hint="A photo before your service starts. It protects you and your professional." />
            </LocateForm>
          </div>
        )}
        {b.checkedInAt && b.status === "confirmed" && !finishOpen(b) && (
          <div className="card ok"><div className="row"><Icon name="check" /><div className="grow"><div className="b">Checked in{b.checkinDistanceFt != null ? " — location confirmed" : ""}</div><div className="small muted">{fmtTime(b.checkedInAt)}{b.startedAt ? " • service in progress" : " • your professional has been notified"}</div></div></div></div>
        )}
        {b.status === "confirmed" && finishOpen(b) && (
          <Link className="btn" href={`/bookings/${b.id}/finish`}>Finish your appointment</Link>
        )}
        {b.status === "confirmed" && checkinOpen(b) && (
          <Link className="btn danger" href={`/bookings/${b.id}/problem`}><Icon name="flag" /> Report a problem</Link>
        )}
        {b.status === "no_show" && <div className="card bad small"><span className="b">Marked as a no-show</span><span className="muted">The deposit was forfeited; the rest became credit with {pro}.</span></div>}

        {((b.reviewMedia ?? []).length > 0 || (b.finishedAt && b.photoUrl)) && (
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Photos from your appointment</span>
            <span className="small">{(b.reviewMedia ?? []).some((m) => m.source !== "client") ? `${pro} added photos or a video from your ${b.serviceName} and would like to show them with your review, together with yours.` : `Your photos${(b.resultMedia ?? []).some((m) => m.kind === "video") ? " and video" : ""} from your ${b.serviceName}.`}</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {((b.reviewMedia ?? []).length ? (b.reviewMedia ?? []) : [...(b.photoUrl ? [{ id: "main", kind: "image" as const, url: b.photoUrl }] : []), ...(b.resultMedia ?? [])]).map((m) => m.kind === "video"
                ? <video key={m.id} src={m.url} controls playsInline preload="metadata" style={{ width: "100%", maxHeight: 320, borderRadius: 12, background: "#111" }} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img key={m.id} src={m.url} alt="" style={{ width: 104, height: 104, objectFit: "cover", borderRadius: 10 }} />)}
            </div>
            <span className={`tag ${b.reviewMediaConsent === "approved" ? "ok" : b.reviewMediaConsent === "declined" ? "" : "warn"}`} style={{ alignSelf: "flex-start" }}>{b.reviewMediaConsent === "approved" ? "You allowed sharing" : b.reviewMediaConsent === "declined" || !b.reviewMediaConsent ? "Not shared" : "Waiting for your answer"}</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {b.reviewMediaConsent !== "approved" && <ActionForm action={setReviewMediaConsent} submitLabel="Show with my review" buttonClass="btn sm" className="col g4"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="choice" value="approved" /></ActionForm>}
              {b.reviewMediaConsent !== "declined" && <ActionForm action={setReviewMediaConsent} submitLabel={b.reviewMediaConsent === "approved" ? "Stop sharing" : "Don't share"} buttonClass="btn ghost sm" className="col g4"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="choice" value="declined" /></ActionForm>}
            </div>
            <span className="xs muted">They show with your review and in {pro}&apos;s gallery for this service. You can change your mind anytime.{autoAt ? ` If you don't choose by ${fmtDate(autoAt, { weekday: "short", month: "short", day: "numeric" })}, they'll show automatically.` : ""}</span>
          </div>
        )}

        {/* Model call bookings are final (owner, 2026-11-28): no cancel button, no refunds. */}
        {b.status === "confirmed" && !started && b.modelCallId && (
          <div className="card small"><span>Model call bookings are final — they can&apos;t be cancelled or refunded. If the professional or Nearest cancels, you get the full amount back as Nearest credit.</span></div>
        )}
        {b.status === "confirmed" && !started && !b.modelCallId && (
          <details className="card">
            <summary className="b" style={{ cursor: "pointer" }}>Cancel appointment</summary>
            <p className="small p" style={{ marginTop: 8 }}>
              {early
                ? `More than ${s["cancel.cutoff_hours"]} hours away: the full ${money(total)} becomes credit with ${pro}.`
                : `Inside ${s["cancel.cutoff_hours"]} hours: the ${money(b.depositCents)} deposit is forfeited, and the rest becomes credit with ${pro}.`}
            </p>
            <p className="xs muted p">No cash refunds. Credits never expire and can&apos;t be transferred or withdrawn.</p>
            <ActionForm action={cancelMyBooking} submitLabel="Cancel appointment" buttonClass="btn danger"><input type="hidden" name="id" value={b.id} /></ActionForm>
          </details>
        )}
      </div>
    </div>
  );
}
