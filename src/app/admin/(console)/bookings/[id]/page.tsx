import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, bookings, users, professionalProfiles, credits, messages, reviews, incidents, modelCalls } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin, isMainOwner } from "@/lib/admin";
import { bookingCode, processingFeeCents } from "@/lib/bookings";
import { addressUnlocked } from "@/lib/appointment";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { howBooked, howPaid, STATUS_LABEL, STATUS_TAG } from "@/lib/booking-details";

export const metadata = { title: "Booking details" };
export const dynamic = "force-dynamic";

const when = (d: Date | null | undefined) => (d ? `${fmtDate(d, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at ${fmtTime(d)}` : null);

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="row between" style={{ gap: 12, alignItems: "flex-start" }}><span className="small muted">{label}</span><span className="small" style={{ textAlign: "right", overflowWrap: "anywhere" }}>{children}</span></div>;
}

export default async function BookingDetails({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = await db.query.bookings.findFirst({ where: eq(bookings.id, id) });
  if (!b) notFound();
  const main = await isMainOwner(user.id);
  const [client, proUser, pro, ledger, msgs, review, incident, call] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, b.studentId) }),
    db.query.users.findFirst({ where: eq(users.id, b.proId) }),
    db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, b.proId) }),
    db.select().from(credits).where(eq(credits.bookingId, b.id)).orderBy(asc(credits.createdAt)),
    db.select().from(messages).where(eq(messages.bookingId, b.id)).orderBy(asc(messages.createdAt)),
    db.query.reviews.findFirst({ where: eq(reviews.bookingId, b.id) }),
    db.query.incidents.findFirst({ where: eq(incidents.bookingId, b.id) }),
    b.modelCallId ? db.query.modelCalls.findFirst({ where: eq(modelCalls.id, b.modelCallId) }) : Promise.resolve(null),
  ]);
  const clientName = `${client?.firstName ?? ""} ${client?.lastName ?? ""}`.trim() || "Client";
  const proName = pro?.businessName || `${proUser?.firstName ?? ""} ${proUser?.lastName ?? ""}`.trim();
  const total = b.chargedCents + b.creditProCents + b.creditGeneralCents;
  const unlocked = addressUnlocked(b);
  const day = fmtDate(b.startsAt, { weekday: "short", month: "short", day: "numeric" });
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const moved = b.locationType === "pro" && Boolean(b.locationAddress && pro?.addressLine) && !norm(b.locationAddress!).includes(norm(pro!.addressLine!));
  const processing = processingFeeCents(b);
  const promo = Math.min(b.promoCents, b.creditGeneralCents);
  const proGets = b.campaignEntryId ? b.campaignPayoutCents : Math.max(0, total - promo - b.serviceFeeCents - processing);
  const nameOf = (uid: string) => (uid === b.studentId ? clientName : uid === b.proId ? proName : "Nearest");

  const timeline: [string, Date | null][] = [
    ["Booked", b.createdAt],
    ["Pro answered the request", b.respondedAt],
    ["Paid", b.paidAt],
    ["24-hour reminder sent", b.remind24At],
    ["2-hour reminder sent", b.remind2At],
    ["Client checked in", b.checkedInAt],
    ["Service started", b.startedAt],
    ["Service finished", b.finishedAt],
    ["Client confirmed the service", b.serviceConfirmedAt],
    ["Payment released to the pro", b.releasedAt],
    ["Marked no-show", b.noShowAt],
    ["Cancelled", b.cancelledAt],
  ];
  const happened = timeline.filter(([, d]) => d).sort((x, y) => x[1]!.getTime() - y[1]!.getTime());

  const consentRows = await (await import("@/lib/consent")).responsesForBooking(b.id);
  return (
    <>
      <AdminHead eyebrow={`Booking ${bookingCode(b.number)}`} title={b.serviceName} right={<Link className="link small" href="/admin/bookings">← All bookings</Link>} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className={`tag ${STATUS_TAG[b.status] ?? ""}`}>{STATUS_LABEL[b.status] ?? b.status}</span>
        <span className="small">{fmtDate(b.startsAt, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} • {fmtTime(b.startsAt)} – {fmtTime(b.endsAt)}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
        <div className="card">
          <span className="eyebrow">Client</span>
          <Row label="Name">{clientName}</Row>
          <Row label="Account">{client?.accountType === "customer" ? "Partner client (18+)" : client?.accountType === "student" ? "Student" : client?.accountType === "professional" && client.alsoStudentAt ? "Student (also a professional)" : client?.accountType ?? "—"}</Row>
          <Row label="Email">{client?.email ?? "—"}</Row>
          <Row label="Phone">{client?.phone ?? "—"}</Row>
          <span className="xs muted">Only Nearest sees the client&apos;s email and phone — never the professional.</span>
        </div>
        <div className="card">
          <span className="eyebrow">Professional</span>
          <Row label="Business">{proName || "—"}</Row>
          <Row label="Name">{`${proUser?.firstName ?? ""} ${proUser?.lastName ?? ""}`.trim() || "—"}</Row>
          <Row label="Email">{proUser?.email ?? "—"}</Row>
          <Row label="Phone">{proUser?.phone ?? "—"}</Row>
          <Link className="link small" href={`/admin/professionals/${b.proId}`}>Open their account</Link>
        </div>
      </div>

      <div className="card">
        <span className="eyebrow">How it was booked</span>
        <Row label="Booked through">{b.channel === "partner" ? "The professional's partner page" : "The Nearest student app"}</Row>
        <Row label="Type">{howBooked(b).slice(1).join(" · ")}</Row>
        {call && <Row label="Model Call">{call.serviceName}</Row>}
        {b.addons?.length ? <Row label="Add-ons">{b.addons.map((a) => `${a.name} (${money(a.priceCents)}${a.extraMin ? `, +${a.extraMin} min` : ""})`).join(", ")}</Row> : null}
        {b.isRequest && <Row label="Request deadline">{when(b.requestExpiresAt) ?? "—"}</Row>}
        <Row label="Booked on">{when(b.createdAt)}</Row>
      </div>

      <div className="card">
        <span className="eyebrow">Where it happens</span>
        <Row label="Where">{b.locationType === "student" ? "The professional travels to the client" : "The client comes to the professional"}</Row>
        <Row label="Address on the booking">{b.locationAddress ?? "None saved"}</Row>
        {b.locationAddress && <Row label="Map"><a className="link" href={`https://maps.google.com/?q=${encodeURIComponent(b.locationAddress)}`} target="_blank" rel="noreferrer">Open in Google Maps</a></Row>}
        <Row label="What the client sees">{b.locationType === "pro" ? (unlocked ? `✓ Address showing since 12:00 AM on ${day}` : `Address locked — unlocks 12:00 AM on ${day}`) : "Their own address (they typed it when booking)"}</Row>
        <Row label="What the professional sees">{b.locationType === "pro" ? (unlocked ? `✓ "Address sent — showing in ${client?.firstName ?? "the client"}'s account"` : `"Your address goes to ${client?.firstName ?? "the client"} at 12:00 AM on ${day}"`) : (unlocked ? "The client's address + Get directions" : `"Their address shows here at 12:00 AM on ${day}"`)}</Row>
        {moved && <span className="small b">The professional&apos;s address has changed since this booking — the client still sees the old one.</span>}
      </div>

      <div className="card">
        <span className="eyebrow">How it was paid</span>
        <Row label="Service price">{money(b.priceCents - b.addonsCents - b.travelFeeCents)}</Row>
        {b.addonsCents > 0 && <Row label="Add-ons">{money(b.addonsCents)}</Row>}
        {b.travelFeeCents > 0 && <Row label="Travel fee">{money(b.travelFeeCents)}</Row>}
        {b.inviteDiscountCents > 0 && <Row label="Invite reward">−{money(b.inviteDiscountCents)}</Row>}
        <Row label="Total">{money(b.priceCents - b.inviteDiscountCents)}</Row>
        <hr className="hr" />
        <Row label="Paid by card">{money(b.chargedCents)}</Row>
        {b.cardCents > 0 && <Row label="Nearest Card">{money(b.cardCents)}</Row>}
        {b.creditGeneralCents - b.cardCents > 0 && <Row label="Nearest credit">{money(b.creditGeneralCents - b.cardCents)}</Row>}
        {b.creditProCents > 0 && <Row label="Credit with this professional">{money(b.creditProCents)}</Row>}
        {promo > 0 && <Row label="Promotional part (pro honors it)">{money(promo)}</Row>}
        {b.balanceDueCents > 0 && <Row label="Paid to the pro at the appointment">{money(b.balanceDueCents)}</Row>}
        <Row label="Deposit inside the price">{money(b.depositCents)}</Row>
        <Row label="In short">{howPaid(b).join(" · ")}</Row>
        <hr className="hr" />
        <Row label="Paid at">{when(b.paidAt) ?? "Not paid"}</Row>
        <Row label="Released to the pro">{when(b.releasedAt) ?? "Not yet"}</Row>
        {b.payoutOwedCents > 0 && <Row label="Waiting for the pro to connect payouts">{money(b.payoutOwedCents)}</Row>}
        {main && <>
          <hr className="hr" />
          <span className="xs muted">Main owner only</span>
          <Row label="Booking fee (Nearest)">{money(b.serviceFeeCents)}</Row>
          <Row label="Card processing">{money(processing)}</Row>
          <Row label={b.releasedAt ? "Professional was paid" : "Professional will be paid"}>{money(proGets)}</Row>
          <Row label="Stripe checkout">{b.stripeCheckoutId ?? "—"}</Row>
          <Row label="Stripe charge">{b.stripeChargeId ?? "—"}</Row>
          <Row label="Payment intent">{b.paymentIntentId ?? "—"}</Row>
          <Row label="Transfer to pro">{b.transferId ?? "—"}</Row>
        </>}
      </div>

      {ledger.length > 0 && (
        <div className="card" style={{ overflowX: "auto" }}>
          <span className="eyebrow">Credit on this booking</span>
          <table className="tbl"><thead><tr><th>When</th><th>Reason</th><th>Kind</th><th>Amount</th></tr></thead>
            <tbody>{ledger.map((c) => <tr key={c.id}><td>{when(c.createdAt)}</td><td>{c.reason}</td><td>{c.promo ? "Promotional" : c.proId ? "With this pro" : "Nearest credit"}</td><td>{c.amountCents < 0 ? "−" : ""}{money(Math.abs(c.amountCents))}</td></tr>)}</tbody></table>
        </div>
      )}

      {consentRows.length > 0 && (
        <div className="card">
          <span className="eyebrow">Consent forms</span>
          {consentRows.map((r) => (
            <Row key={r.id} label={r.title}>
              {r.status === "signed" ? <>Signed {r.signedAt ? when(r.signedAt) : ""} by {r.signerName}{r.signer === "guardian" ? " (parent or guardian)" : ""} · {r.answers.filter((a) => a.yes).length} Yes · <a className="link" href={`/api/consent/${r.id}`}>PDF</a></> : "Waiting for the parent or guardian"}
            </Row>
          ))}
        </div>
      )}

      <div className="card">
        <span className="eyebrow">Timeline</span>
        {happened.map(([label, d]) => <Row key={label} label={label}>{when(d)}</Row>)}
        {b.checkedInAt && <Row label="Check-in location">{b.checkinDistanceFt != null ? `${b.checkinDistanceFt} ft from the address` : "Not compared"}{b.checkinPhotoUrl ? " • photo taken" : ""}</Row>}
      </div>

      {(review || incident) && (
        <div className="card">
          <span className="eyebrow">Review and problems</span>
          {review && <Row label="Review">{review.rating}/5{review.body ? ` — “${review.body}”` : ""}{review.hidden ? " (hidden)" : ""}</Row>}
          {incident && <Row label="Problem reported">{incident.reason} — {incident.status}{incident.details ? ` — ${incident.details}` : ""} <Link className="link" href="/admin/incidents">Open</Link></Row>}
        </div>
      )}

      <div className="card">
        <span className="eyebrow">Messages ({msgs.length})</span>
        {msgs.length === 0 && <span className="small muted">No messages on this booking.</span>}
        {msgs.map((m) => <div key={m.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}><span className="xs muted">{nameOf(m.senderId)} • {when(m.createdAt)}</span><span className="small" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</span></div>)}
      </div>
    </>
  );
}
