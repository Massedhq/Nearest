import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { db, cities } from "@/db";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { classCounts, getClass, MODEL_MIN_AGE, modelSpotsLeft, openToModels } from "@/lib/live-classes";
import { fmtDate, fmtTime, money } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Model call", robots: { index: false, follow: false } };

/** Public share link for a Model Call Class (anyone 18+). Booking needs a Nearest account. No class wording. */
export default async function PublicClassCall({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getClass(id);
  if (!c || c.status === "draft") notFound();
  const [k, city, { userId }] = await Promise.all([
    classCounts(c.id),
    c.cityId ? db.query.cities.findFirst({ where: eq(cities.id, c.cityId), columns: { name: true } }) : null,
    auth(),
  ]);
  const left = modelSpotsLeft(k);
  const open = openToModels(c, k) && left > 0;
  const book = `/book/class/${c.id}`;
  return (
    <div className="scr">
      <div className="top" style={{ justifyContent: "center" }}><Image src="/brand/nearest-wordmark.png" alt="Nearest" width={140} height={36} /></div>
      <div className="body">
        <ModelCallGallery photos={c.photos} video={null} alt={c.modelTitle} />
        <div className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Model call</span>
          <span className="disp h2">{c.modelTitle}</span>
          <span className="small muted">Nearest{city?.name ? ` • ${city.name}` : ""}</span>
          <div className="row small"><Icon name="cal" size="s" /> {fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} • from {fmtTime(c.startsAt)}</div>
          <div className="row small"><Icon name="clock" size="s" /> About {c.serviceMinutes} minutes</div>
          <div className="row between"><span className="small">Bring your own hair</span><span className="b">{money(c.priceOwnCents)}</span></div>
          <div className="row between"><span className="small">Hair included</span><span className="b">{money(c.priceHairCents)}</span></div>
          {open && <div className="chips"><span className="tag warn">{left} spot{left === 1 ? "" : "s"} left</span><span className="tag">{MODEL_MIN_AGE}+</span></div>}
        </div>
        {c.modelAbout && <div className="card"><p className="small p" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.modelAbout}</p></div>}
        <div className="card small" style={{ gap: 4 }}><span>Photos and video may be taken. Model call bookings are final — no cancellations or refunds.</span></div>
        {!open ? (
          <div className="card small">{c.status === "cancelled" ? "This model call was cancelled." : k.seatsPaid < c.minSeats && c.status === "published" ? "Booking for this model call opens soon. Check back here." : "This model call is full or no longer open."}</div>
        ) : userId ? (
          <Link className="btn" href={book}>Book a spot</Link>
        ) : (
          <>
            <Link className="btn" href={`/mc/${c.id}/join`}>Book a spot — create a quick account</Link>
            <Link className="btn ghost" href={`/sign-in?redirect_url=${encodeURIComponent(book)}`}>I already have a Nearest account</Link>
            <span className="xs muted" style={{ textAlign: "center" }}>Anyone {MODEL_MIN_AGE}+ — no school or ID needed.</span>
          </>
        )}
      </div>
    </div>
  );
}
