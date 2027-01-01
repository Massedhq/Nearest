import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, bookings, users, studentProfiles, incidents, reviews } from "@/db";
import { requirePro } from "@/lib/pro";
import { BookingRequestActions } from "@/components/BookingRequestActions";
import { addressUnlocked, noShowAllowedAt } from "@/lib/appointment";
import { bookingCode } from "@/lib/bookings";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { ServiceTimer } from "@/components/ServiceTimer";
import { proStart, proFinish, proNoShow } from "@/app/day-actions";
import { proCancelBooking } from "@/app/pro/pay-actions";
import { ReviewMediaUploader } from "@/components/ReviewMediaUploader";
import { ReviewMediaReplace } from "@/components/ReviewMediaReplace";
import { removeReviewMedia } from "@/app/pro/review-media-actions";

export const metadata = { title: "Appointment" };
export const dynamic = "force-dynamic";

export default async function ProAppointment({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ accepted?: string; activated?: string; activation?: string; form?: string }> }) {
  const sp2 = await searchParams;
  const { user, profile, assisting } = await requirePro({ assistant: true });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const row = (await db.select({ b: bookings, first: users.firstName, last: users.lastName, sp: studentProfiles }).from(bookings)
    .innerJoin(users, eq(users.id, bookings.studentId)).leftJoin(studentProfiles, eq(studentProfiles.userId, bookings.studentId))
    .where(and(eq(bookings.id, id), eq(bookings.proId, user.id))).limit(1))[0];
  if (!row) notFound();
  const { b, first, last, sp } = row;
  const complaint = await db.query.incidents.findFirst({ where: eq(incidents.bookingId, b.id) });
  const review = await db.query.reviews.findFirst({ where: eq(reviews.bookingId, b.id) });
  const student = { firstName: first, lastName: last };
  const who = b.channel === "partner" ? "client" : "student";
  const noShowAt = await noShowAllowedAt(b);
  const canNoShow = b.status === "confirmed" && !b.checkedInAt && Date.now() >= noShowAt.getTime();
  const total = b.chargedCents + b.creditProCents + b.creditGeneralCents;
  const cardUsed = await (await import("@/lib/nearest-cards")).cardForBooking(b);
  const live = b.status === "confirmed";
  const pm = (await import("@/lib/bookings")).proMoney(b);
  const addrDay = fmtDate(b.startsAt, { weekday: "short", month: "short", day: "numeric" });
  const autoAt = await (await import("@/lib/review-share")).autoApproveAt(b);
  const activeBooking = ["requested", "pending_payment", "confirmed", "completed"].includes(b.status);
  const consentLib = await import("@/lib/consent");
  const consent = await consentLib.consentStatus(b);
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const addressMoved = b.locationType === "pro" && Boolean(b.locationAddress && profile.addressLine) && !norm(b.locationAddress!).includes(norm(profile.addressLine!));

  return (
    <div className="scr">
      <TopBar title={`${fmtTime(b.startsAt)} appointment`} back="/pro/appointments" />
      <div className="body">
        {sp2.accepted && b.status === "confirmed" && <div className="card ok small"><span className="b">{sp2.activated ? "Membership active — booking accepted! 🎉" : "Booking accepted!"}</span><span>Your client has been notified that you confirmed.</span></div>}
        {consent.items.length > 0 && activeBooking && (
          <div className="card" style={{ gap: 8, ...(consent.done ? {} : { borderColor: "#C98A1F" }) }}>
            {sp2.form === "needed" && !consent.done && <span className="small err">You can start once the consent form is signed.</span>}
            {consent.items.map(({ form: f, response: r }) => {
              const flags = r?.status === "signed" ? consentLib.flagged(r) : [];
              return (
                <div key={f.id} className="col" style={{ gap: 6 }}>
                  <span className="row" style={{ justifyContent: "space-between", gap: 10 }}>
                    <b className="small">{f.title}</b>
                    <span className={`tag ${r?.status === "signed" ? "ok" : "warn"}`}>{r?.status === "signed" ? "Form signed" : "Form needed"}</span>
                  </span>
                  {r?.status === "signed" ? (
                    assisting ? <span className="xs muted">Signed. Only {profile.displayName || "the professional"} can read the answers.</span> : (
                      <>
                        {flags.length ? flags.map((a) => <span key={a.id} className="small cq-flag"><b>{a.q.replace(/\s*\(.*?\)\s*/g, " ").replace(/\?$/, "").trim()}:</b> Yes{a.detail ? ` — ${a.detail}` : ""}</span>) : <span className="small">Everything answered No.</span>}
                        {flags.length > 0 && <span className="xs muted">Everything else answered No.</span>}
                      </>
                    )
                  ) : <span className="xs muted">{r?.status === "pending_guardian" ? `Waiting for the ${who}'s parent or guardian to sign (emailed).` : `Your ${who} hasn't signed it yet. Check-in and Start service stay locked until it's signed.`}</span>}
                </div>
              );
            })}
            {!assisting && consent.items.some((i) => i.response?.status === "signed") && <Link className="btn ghost sm" href={`/pro/appointments/${b.id}/consent`}>See every answer · Download PDF</Link>}
            <span className="xs muted">Private health information. Only you and Nearest can open it.</span>
          </div>
        )}
        {!profile.payoutsEnabled && ["pending_payment", "confirmed", "completed"].includes(b.status) && (
          <div className="card warn small" style={{ gap: 6 }}>
            <span className="b">Set up payouts so you get paid</span>
            <span>You don&apos;t have a payout account yet. Nearest holds your money from this booking safely until you add one.</span>
            <Link className="btn sm" href="/pro/payments" style={{ alignSelf: "flex-start" }}>Set up payouts</Link>
          </div>
        )}
        {sp2.activation === "cancelled" && b.status === "requested" && <div className="card small"><span>No payment was made — the request is still waiting for you.</span></div>}
        {b.status === "requested" && (
          <div className="card warn" style={{ gap: 8 }}>
            <span className="eyebrow">New booking request</span>
            <span className="small">A client wants this appointment. Accept it to confirm{b.requestExpiresAt ? ` — before ${fmtDate(b.requestExpiresAt, { month: "short", day: "numeric" })} at ${fmtTime(b.requestExpiresAt)}, when it expires` : ""}.</span>
            <BookingRequestActions id={b.id} />
          </div>
        )}
        {b.checkedInAt && live && !b.startedAt && (
          <div className="card ok"><div className="row"><Icon name="check" /><div className="grow"><div className="b">Your client has checked in</div><div className="small muted">{fmtTime(b.checkedInAt)}{b.checkinDistanceFt != null ? ` • location confirmed (${b.checkinDistanceFt} ft)` : " • location not compared"}</div></div></div></div>
        )}
        {complaint && <div className="card bad small"><span className="b">The student reported a problem: {complaint.reason}</span><span className="muted">Nearest is reviewing it.</span></div>}

        {b.locationType === "student" ? (
          <div className="card warn" style={{ gap: 6 }}>
            <div className="row"><Icon name="car" /><span className="b">You travel to the {who}</span></div>
            <span className="small">{addressUnlocked(b) ? <>Their address: <span className="b">{b.locationAddress}</span></> : `Their address shows here at 12:00 AM on ${addrDay}.`}{b.travelFeeCents > 0 ? ` Your ${money(b.travelFeeCents)} travel fee is included in the price.` : ""}</span>
            {addressUnlocked(b) && b.locationAddress && <a className="link small" href={`https://maps.google.com/?q=${encodeURIComponent(b.locationAddress)}`} target="_blank" rel="noreferrer">Get directions</a>}
          </div>
        ) : (
          <div className="card ok" style={{ gap: 6 }}>
            <div className="row"><Icon name="home" /><span className="b">The {who} comes to you</span></div>
            <span className="small">At your place — you don&apos;t travel.</span>
            {activeBooking && (addressUnlocked(b) ? (
              <div className="row top-a" style={{ gap: 8 }}><Icon name="check" /><span className="small"><span className="b">Address sent</span> — showing in {first}&apos;s account since 12:00 AM on {addrDay}{b.locationAddress ? <>: <span className="b">{b.locationAddress}</span></> : ""}</span></div>
            ) : (
              <div className="row top-a" style={{ gap: 8 }}><Icon name="lock" /><span className="small">Your address goes to {first} at 12:00 AM on {addrDay}. Until then it stays private.</span></div>
            ))}
            {activeBooking && addressMoved && <span className="small b">This is the address you had when they booked. If you&apos;ve moved, message {first} your new address.</span>}
          </div>
        )}
        <div className="card">
          <div className="row between"><span className="b">{b.serviceName}</span><span className="xs muted">#{bookingCode(b.number)}</span></div>
          <div className="small">{fmtDate(b.startsAt, { weekday: "long", month: "short", day: "numeric" })} • {fmtTime(b.startsAt)} – {fmtTime(b.endsAt)}</div>
          <hr className="hr" />
          <div className="row"><div className="avatar sm">{(first ?? "?")[0]}{(last ?? "")[0]}</div><div className="grow"><div className="b">{first} {last?.[0]}.</div>{b.channel === "partner" ? <div className="xs badge mute">Partner client — booked from your partner page</div> : <div className="xs badge"><Icon name="shield" size="s" /> Verified Student</div>}</div>
            <Link className="iconbtn" href={`/pro/appointments/${b.id}/messages`} aria-label="Message"><Icon name="msg" /></Link></div>
          {(sp?.prefersText || sp?.wantsAsl) && <div className="row small"><Icon name="hand" size="s" /><span className="muted">{[sp?.prefersText && "Prefers text communication", sp?.wantsAsl && "Looking for ASL"].filter(Boolean).join(" • ")}</span></div>}
          <hr className="hr" />
          {/* The professional sees only her own money (2026-12-07, owner): never the client's total or Nearest's booking fee. */}
          <div className="row between"><span>{b.paidAt ? "Paid" : "Client pays you"}</span><span className="b">{money(pm.paid)}</span></div>
          {(b.travelFeeCents > 0 || b.addonsCents > 0) && <span className="xs muted">Includes {[b.addonsCents > 0 && `${money(b.addonsCents)} in add-ons`, b.travelFeeCents > 0 && `your ${money(b.travelFeeCents)} travel fee`].filter(Boolean).join(" and ")}.</span>}
          {b.promoCents > 0 && <span className="xs muted">{cardUsed?.kind === "free" ? "A Nearest Free Card covered your free service" : cardUsed ? "A Nearest Card" : "Nearest promotional credit"} ({money(b.promoCents)}) — you honor this part.</span>}
          {b.inviteDiscountCents > 0 && <span className="xs muted">Includes the {money(b.inviteDiscountCents)} student invite reward you agreed to.</span>}
          <div className="row between"><span>Stripe card processing fee{pm.estimated ? " (about)" : ""}</span><span className="b">−{money(pm.processing)}</span></div>
          <div className="row between"><span className="b">{b.transferId ? "Amount deposited" : "Amount to be deposited"}</span><span className="b">{money(pm.deposit)}</span></div>
          {b.balanceDueCents > 0 && <div className="row between"><span>Collect at the appointment (Model Call deposit booking)</span><span className="b">{money(b.balanceDueCents)}</span></div>}
          <span className="xs muted">{b.status === "completed" ? (b.payoutOwedCents ? "Released — set up payouts to receive it" : "Released to you") : b.paidAt ? `Held until the ${who} releases it` : "Not paid yet"}</span>
        </div>
        {b.bundleId && (
          <div className="card small" style={{ gap: 4 }}>
            <span className="b">Part of a Bundle Me booking</span>
            <span>This student booked several services for the same week through Nearest&apos;s Bundle Me — you&apos;re one of their picks.</span>
          </div>
        )}
        {b.inviteDiscountCents > 0 && (
          <div className="card ok small" style={{ gap: 4 }}>
            <span className="b">This student is using a {money(b.inviteDiscountCents)} invite reward</span>
            <span>This is how Nearest rewards students for sharing the platform — and it keeps you booked. It applies only to a student&apos;s first booking with you.</span>
          </div>
        )}

        {live && !b.startedAt && consent.done && <form action={proStart}><input type="hidden" name="id" value={b.id} /><button className="btn" type="submit">Start service</button></form>}
        {live && b.startedAt && !b.finishedAt && (
          <>
            <div className="card" style={{ alignItems: "center", gap: 10, padding: 22 }}>
              <span className="tag warn">Service in progress</span>
              <ServiceTimer startedAt={b.startedAt.toISOString()} />
              <span className="small muted">Started {fmtTime(b.startedAt)}</span>
            </div>
            <p className="xs muted p" style={{ textAlign: "center", margin: 0 }}>When you finish, we send {student?.firstName ?? "your client"} the completion steps. Only the customer can release payment.</p>
            <form action={proFinish}><input type="hidden" name="id" value={b.id} /><button className="btn" type="submit">Finish service &amp; send completion steps</button></form>
          </>
        )}
        {live && b.finishedAt && (
          <>
            <div className="card"><div className="row"><Icon name="send" /><div className="grow"><div className="b">Completion link sent</div><div className="small muted">{fmtTime(b.finishedAt)} • to {student?.firstName ?? "your client"}&apos;s Nearest app</div></div></div></div>
            <div className="card" style={{ gap: 0 }}>
              {[
                ["Service confirmed", b.serviceConfirmedAt ? fmtTime(b.serviceConfirmedAt) : null, Boolean(b.serviceConfirmedAt)],
                ["Photo submitted", b.photoUrl ? `Portfolio permission: ${b.photoForPortfolio ? "Yes" : "No"}` : null, Boolean(b.photoUrl)],
                ["Review", review ? `${"★".repeat(review.rating)}` : b.photoUrl ? "In progress" : null, Boolean(review)],
                ["Customer releases payment", b.releasedAt ? fmtTime(b.releasedAt) : null, Boolean(b.releasedAt)],
              ].map(([label, sub, done], i, arr) => {
                const current = !done && (i === 0 || arr[i - 1][2]);
                return (
                  <div key={label as string} className="row top-a" style={{ gap: 12, padding: "8px 0" }}>
                    <span aria-hidden="true" style={{ width: 14, height: 14, marginTop: 3, borderRadius: 7, flex: "none", background: done ? "#ECE8E1" : current ? "#E3C58A" : "transparent", border: done || current ? "none" : "1.5px solid #6E6A63" }} />
                    <div className="col g4"><span className={done || current ? "b small" : "small"}>{label as string}</span>{sub && <span className="xs muted">{sub as string}</span>}</div>
                  </div>
                );
              })}
            </div>
            <div className="card"><div className="row between"><span>When released</span><span className="b">{money(pm.deposit)} → Available</span></div></div>
            <p className="xs muted p" style={{ margin: 0 }}>If the customer leaves without finishing, Nearest applies its completion policy automatically.</p>
          </>
        )}
        {b.status === "completed" && <div className="card ok small"><span className="b">Completed — payment released.</span></div>}
        {b.finishedAt && ["confirmed", "completed"].includes(b.status) && (
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Photos &amp; videos for their review</span>
            <span className="small">Add your own photos or a video from this appointment to show with {first ?? "your client"}&apos;s review.</span>
            {(b.reviewMedia ?? []).length > 0 && (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {(b.reviewMedia ?? []).map((m) => (
                  <div key={m.id} className="col" style={{ gap: 4, width: 104 }}>
                    {m.kind === "video"
                      ? <video src={m.url} muted playsInline preload="metadata" style={{ width: 104, height: 104, objectFit: "cover", borderRadius: 10, background: "#111" }} />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={m.url} alt="" style={{ width: 104, height: 104, objectFit: "cover", borderRadius: 10 }} />}
                    {m.source === "client" && <span className="xs muted">From {first ?? "your client"}</span>}
                    <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                      {m.source !== "client" && <ReviewMediaReplace userId={user.id} bookingId={b.id} mediaId={m.id} kind={m.kind} />}
                      <form action={removeReviewMedia}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="mediaId" value={m.id} /><button className="link xs" type="submit">Remove</button></form>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {(b.reviewMedia ?? []).length > 0 && (
              <span className={`tag ${b.reviewMediaConsent === "approved" ? "ok" : b.reviewMediaConsent === "declined" ? "" : "warn"}`} style={{ alignSelf: "flex-start" }}>
                {b.reviewMediaConsent === "approved" ? (review && !review.hidden ? "Showing with their review" : "Approved — shows once they leave a review") : b.reviewMediaConsent === "declined" ? `${first ?? "Your client"} chose not to share these` : `Waiting for ${first ?? "your client"} to approve`}
              </span>
            )}
            <span className="xs muted">{b.photoForPortfolio ? `${first ?? "Your client"} allowed sharing when they finished, so these show with their review.` : autoAt ? `${first ?? "Your client"} is asked to approve them. You can replace or remove any of yours until then. If they don't answer, they show automatically on ${fmtDate(autoAt, { weekday: "short", month: "short", day: "numeric" })} (changing a photo restarts the wait).` : `${first ?? "Your client"} is asked to approve them first — nothing shows until they do. You can replace or remove any of yours until then.`}</span>
            <ReviewMediaUploader userId={user.id} bookingId={b.id} count={(b.reviewMedia ?? []).length} videos={(b.reviewMedia ?? []).filter((m) => m.kind === "video").length} />
          </div>
        )}
        {b.status === "no_show" && <div className="card small"><span className="b">Marked as a no-show.</span></div>}

        {live && !b.checkedInAt && (
          <div className="card small">
            <div className="row"><Icon name="clock" size="s" /><span className="grow">No-show option unlocks after the grace period{canNoShow ? "" : ` (${fmtTime(noShowAt)})`}.</span></div>
            {canNoShow && <ActionForm action={proNoShow} submitLabel="Mark customer no-show" buttonClass="btn danger sm"><input type="hidden" name="id" value={b.id} /></ActionForm>}
          </div>
        )}
        {live && b.startsAt.getTime() > Date.now() && (
          <details><summary className="link small" style={{ cursor: "pointer" }}>Cancel appointment</summary>
            <p className="xs muted p" style={{ margin: "8px 0" }}>The student gets the full amount back as Nearest credit, and it counts toward your cancellation rate.</p>
            <ActionForm action={proCancelBooking} submitLabel="Cancel appointment" buttonClass="btn danger sm"><input type="hidden" name="id" value={b.id} /></ActionForm>
          </details>
        )}
      </div>
    </div>
  );
}
