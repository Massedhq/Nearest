import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, bookings, professionalProfiles } from "@/db";
import { getViewer } from "@/lib/viewer";
import { stripe, stripeEnabled } from "@/lib/stripe";
import { confirmFromCheckout, syncCheckout, bookingCode } from "@/lib/bookings";
import { fmtDate, fmtTime } from "@/lib/time";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment", robots: { index: false, follow: false } };

/**
 * Where Stripe sends people after paying for a booking (2026-12-12, Cash App fix). Cash App Pay leaves the browser for
 * the Cash App and can come back in a different browser where they aren't signed in — so this page is public: it asks
 * Stripe whether the money arrived, confirms the booking, and always shows a clear answer instead of a blank screen.
 * Signed in as the person who booked → straight to their booking.
 */
export default async function Paid({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const sid = (await searchParams).session_id ?? "";
  let bookingId: string | null = null;
  if (/^cs_[A-Za-z0-9_]{10,200}$/.test(sid) && stripeEnabled()) {
    try {
      const s = await stripe().checkout.sessions.retrieve(sid);
      bookingId = s.metadata?.bookingId ?? null;
      if (bookingId) await confirmFromCheckout(sid);
    } catch (e) { console.error("paid page", e); }
  }
  const b = bookingId ? await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) }) : null;
  if (!b) {
    return (
      <Shell>
        <span className="disp h2">We couldn&apos;t find that payment</span>
        <span className="small muted">If you were charged, your booking is safe — open Nearest and check My bookings.</span>
        <Link className="btn" href="/bookings">Open my bookings</Link>
      </Shell>
    );
  }
  const now = await syncCheckout(b);
  const viewer = await getViewer().catch(() => null);
  if (viewer?.user?.id === b.studentId) redirect(now.state === "paid" ? `/bookings/${b.id}?booked=1` : `/bookings/${b.id}`);
  const pro = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, b.proId), columns: { businessName: true } });
  const when = `${fmtDate(b.startsAt, { weekday: "long", month: "long", day: "numeric" })} at ${fmtTime(b.startsAt)}`;
  return (
    <Shell refresh={now.state === "processing"}>
      {now.state === "paid" ? (
        <>
          <Icon name="check" size="xl" />
          <span className="disp h2">You&apos;re Booked</span>
          <span className="small">{b.serviceName}{pro?.businessName ? ` with ${pro.businessName}` : ""}</span>
          <span className="small muted">{when} · Booking #{bookingCode(b.number)}</span>
          <span className="xs muted">Your payment went through. You&apos;ll also get a confirmation by email and in your Nearest notifications.</span>
        </>
      ) : now.state === "processing" ? (
        <>
          <span className="disp h2">Payment received — finishing up</span>
          <span className="small muted">Stripe has your payment and is confirming it. This page updates on its own — you don&apos;t need to pay again.</span>
        </>
      ) : (
        <>
          <span className="disp h2">Your payment isn&apos;t finished</span>
          <span className="small muted">You haven&apos;t been charged for this booking yet. Open it to finish paying or pick another time.</span>
        </>
      )}
      <Link className="btn" href={`/bookings/${b.id}${now.state === "paid" ? "?booked=1" : ""}`}>Open my booking</Link>
      <span className="xs muted">Paid with Cash App? It can bring you back in a different browser. If Nearest asks you to sign in, use the same account you booked with.</span>
    </Shell>
  );
}

function Shell({ children, refresh = false }: { children: React.ReactNode; refresh?: boolean }) {
  return (
    <div className="scr">
      {refresh && <meta httpEquiv="refresh" content="5" />}
      <div className="top" style={{ justifyContent: "center" }}><Image src="/brand/nearest-wordmark.png" alt="Nearest" width={140} height={36} /></div>
      <div className="body">
        <div className="card" style={{ alignItems: "center", textAlign: "center", padding: 22, gap: 10 }}>{children}</div>
      </div>
    </div>
  );
}
