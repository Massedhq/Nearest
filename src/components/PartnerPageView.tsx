import Link from "next/link";
import { ContributorBadge } from "@/components/ContributorBadge";
import { contributorSince, earnedLabel } from "@/lib/contributor";
import { PARTNER_SIDE_SQL } from "@/lib/model-calls";
import Image from "next/image";
import { and, asc, desc, eq, gt, inArray, sql, ne } from "drizzle-orm";
import { db, professionalProfiles, proServices, modelCalls, reviews, bookings } from "@/db";
import { ReviewsPopup } from "@/components/ReviewsPopup";
import { ServiceGallery } from "@/components/ServiceGallery";
import { serviceGalleries } from "@/lib/recent-work";
import { publicReviewMedia } from "@/lib/review-media";
import { liveProWhere } from "@/lib/search";
import { partnerPagePath, videoInfo, PARTNER_APPLY_PATH, type publicPartnerPage } from "@/lib/partners";
import { partnerName, sidePrice } from "@/lib/partner-booking";
import { money } from "@/lib/time";
import { abs } from "@/lib/public/site";
import { instagramHandle, instagramUrl, tiktokHandle, tiktokUrl, facebookHandle, facebookUrl, pinterestHandle, pinterestUrl } from "@/lib/social";
import { SaveToPhone } from "@/components/SaveToPhone";
import { shopProducts, soldOut } from "@/lib/shop";
import { ShareLinkButton } from "@/app/link/[slug]/ShareLinkButton";

const ACCENT = "#E8C4C0";
const eyebrow = { fontSize: 11, letterSpacing: 2, color: "#B8B2A7", textTransform: "uppercase" as const, fontWeight: 700 };
const tile = { display: "flex", alignItems: "center", gap: 12, background: "#121214", border: "1px solid #2A2A2E", borderRadius: 14, padding: "10px 12px", textDecoration: "none", color: "#F4F1EA" };

/** A Nearest Partner page (public at /link/<slug>, or a private preview for the partner). */
export async function PartnerPageView({ r, preview = false }: { r: NonNullable<Awaited<ReturnType<typeof publicPartnerPage>>>; preview?: boolean }) {
  const id = r.p.userId;
  const name = partnerName(r); // their alias when they chose one for the partner page
  const top = r.page.topServiceIds.slice(0, 4);
  const contributor = await contributorSince(id);
  const [[live], topServices, fallback, calls, [rating]] = await Promise.all([
    db.select({ id: professionalProfiles.userId }).from(professionalProfiles).where(and(eq(professionalProfiles.userId, id), ...liveProWhere(null, "all", { partnerPage: true }))).limit(1),
    top.length ? db.select().from(proServices).where(and(eq(proServices.userId, id), eq(proServices.active, true), inArray(proServices.id, top), ne(proServices.showOn, "student"))) : Promise.resolve([]),
    db.select().from(proServices).where(and(eq(proServices.userId, id), eq(proServices.active, true), ne(proServices.showOn, "student"))).orderBy(asc(proServices.sort)).limit(4),
    db.select({ n: sql<number>`count(*)::int`, min: sql<number | null>`min(${modelCalls.publicPriceCents})::int` }).from(modelCalls).where(and(eq(modelCalls.userId, id), eq(modelCalls.status, "open"), gt(modelCalls.startsAt, new Date()), sql`${modelCalls.spotsTaken} < ${modelCalls.spots}`, PARTNER_SIDE_SQL)),
    db.select({ avg: sql<number | null>`avg(${reviews.rating})::float`, n: sql<number>`count(*)::int` }).from(reviews).where(and(eq(reviews.proId, id), eq(reviews.hidden, false))),
  ]);
  // The rating opens the reviews in a pop-up (2026-12-07, owner); approved appointment photos show with each review.
  const revRows = rating.n > 0 ? await db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt, media: bookings.reviewMedia, consent: bookings.reviewMediaConsent })
    .from(reviews).innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .where(and(eq(reviews.proId, id), eq(reviews.hidden, false))).orderBy(desc(reviews.createdAt)).limit(30) : [];
  const popupReviews = revRows.map((v) => ({ id: v.id, rating: v.rating, body: v.body, date: v.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }), media: publicReviewMedia(v.media, v.consent).map((m) => ({ id: m.id, kind: m.kind, url: m.url })) }));
  const products = await shopProducts(id);
  const bookable = Boolean(live);
  const services = top.length ? top.map((sid) => topServices.find((s) => s.id === sid)).filter((s): s is NonNullable<typeof s> => Boolean(s)) : fallback;
  const galleries = await serviceGalleries(id, services.map((v) => ({ id: v.id, name: v.name })));
  const gal = (sid: string) => (galleries.get(sid) ?? []).map((m) => ({ id: m.id, kind: m.kind, url: m.url, date: m.at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" }) }));
  // The partner side books here, open to anyone, with no $150 cap (2026-11-09). The student side (/pro-<slug>) stays separate.
  const bookHref = `${partnerPagePath(r.p.slug!)}/book`;
  // Model Calls open THIS partner's own public Model Calls page (public price, anyone 18+), never the student profile.
  const studentPage = `${partnerPagePath(r.p.slug!)}/model-calls`;
  const openCalls = calls[0]?.n ?? 0;
  const socials = [
    [instagramHandle(r.p.instagram), instagramUrl, "Instagram", <><rect key="a" x="4" y="4" width="16" height="16" rx="4.5" /><circle key="b" cx="12" cy="12" r="3.6" /><path key="c" d="M16.8 7.2v.01" /></>],
    [tiktokHandle(r.p.tiktok), tiktokUrl, "TikTok", <><path key="a" d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5" /><path key="b" d="M14 4c.5 2.6 2.4 4.3 5 4.5" /></>],
    [facebookHandle(r.p.facebook), facebookUrl, "Facebook", <path key="a" d="M14.5 8.5H16V5.6c-.3 0-1.2-.1-2.3-.1-2.3 0-3.7 1.4-3.7 3.9V12H7.5v3.2H10V21h3.1v-5.8h2.5l.4-3.2h-2.9V9.7c0-.8.3-1.2 1.4-1.2z" />],
    [pinterestHandle(r.p.pinterest), pinterestUrl, "Pinterest", <><circle key="a" cx="12" cy="12" r="8.5" /><path key="b" d="M10.6 20.2 12.3 13" /><path key="c" d="M11.4 16.3c.5.6 1.3 1 2.2 1 2.3 0 3.9-2.1 3.9-4.7 0-2.6-2.2-4.5-5-4.5-3.1 0-5 2.1-5 4.5 0 1.1.5 2.2 1.4 2.6" /></>],
  ] as const;

  return (
    <div style={{ minHeight: "100dvh", background: "#000", color: "#F4F1EA", fontFamily: "var(--font-body), system-ui, sans-serif" }}>
      {preview && <div role="note" style={{ background: "#2B2410", color: "#E9CF8E", textAlign: "center", fontSize: 12, fontWeight: 800, padding: "8px 12px" }}>Preview — this is how your partner page looks. It goes live when your profile is approved.</div>}
      <main style={{ maxWidth: 480, margin: "0 auto", padding: "22px 16px 32px", display: "flex", flexDirection: "column", gap: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Link href="/" style={{ fontFamily: "var(--font-display), Georgia, serif", fontSize: 22, color: "#F4F1EA", textDecoration: "none" }}>Nearest</Link>
          <ShareLinkButton url={abs(partnerPagePath(r.p.slug!))} name={name} />
        </div>

        <section style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
          {r.p.photoUrl
            ? <Image src={r.p.photoUrl} alt={name} width={184} height={184} priority style={{ width: 184, height: 184, borderRadius: 20, objectFit: "cover", border: `2px solid ${ACCENT}` }} />
            : <div style={{ width: 184, height: 184, borderRadius: 20, border: `2px solid ${ACCENT}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 48, fontFamily: "var(--font-display), Georgia, serif" }}>{name.slice(0, 2).toUpperCase()}</div>}
          <h1 style={{ margin: 0, fontFamily: "var(--font-display), Georgia, serif", fontWeight: 500, fontSize: 32, lineHeight: 1.1 }}>{name}</h1>
          {(r.page.headline || r.p.businessName) && <span style={{ fontSize: 14, color: "#D9D4CA" }}>{r.page.headline || r.p.businessName}</span>}
          {contributor && <ContributorBadge name={name} earned={earnedLabel(contributor)} align="center" />}
          {rating.n > 0
            ? <ReviewsPopup avg={Number(rating.avg)} count={rating.n} reviews={popupReviews} name={name} />
            : <span style={{ color: "#B8B2A7", fontSize: 13 }}>New on Nearest</span>}
          <div style={{ display: "flex", gap: 10 }}>
            {socials.map(([h, toUrl, label, icon]) => h ? (
              <a key={label} href={toUrl(h)} target="_blank" rel="noopener noreferrer" aria-label={label} style={{ width: 40, height: 40, borderRadius: 20, border: "1px solid #2A2A2E", display: "flex", alignItems: "center", justifyContent: "center", color: "#F4F1EA" }}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">{icon}</svg>
              </a>
            ) : null)}
          </div>
        </section>

        {bookable ? (
          <Link href={bookHref} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: ACCENT, color: "#0B0B0C", textDecoration: "none", borderRadius: 18, padding: 18, textAlign: "center" }}>
            <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: 2, textTransform: "uppercase" }}>Book an appointment</span>
            <span style={{ fontSize: 12, fontWeight: 600 }}>Booked and paid securely on Nearest</span>
          </Link>
        ) : (
          <div style={{ border: "1px solid #3A3A3F", borderRadius: 18, padding: 16, textAlign: "center", fontSize: 13, color: "#D9D4CA" }}>Booking with {name} opens soon.</div>
        )}

        {bookable && services.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={eyebrow}>Top services</span>
            {services.map((s) => (
              <div key={s.id} style={tile}>
                {/* The photo is the service's gallery: its photo + approved photos from earlier bookings of it (2026-12-07). */}
                <ServiceGallery cover={s.photoUrl} name={s.name} items={gal(s.id)} bookHref={`${bookHref}/${s.id}`} accent={ACCENT} />
                <Link href={`${bookHref}/${s.id}`} style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0, color: "inherit", textDecoration: "none" }}>{/* straight to booking this service, not the whole profile */}
                <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}><span style={{ fontSize: 14, fontWeight: 800 }}>{s.name}{s.adultsOnly ? " (18+)" : ""}{s.forKids ? " · Kids" : ""}</span><span style={{ fontSize: 12, color: "#B8B2A7" }}>{money(sidePrice(s))} · {s.durationMin} min</span>{s.videoUrl && <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>360° view available</span>}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: ACCENT }}>Book</span>
                </Link>
              </div>
            ))}
          </section>
        )}

        {bookable && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {studentPage ? (
              <Link href={studentPage} style={{ display: "flex", flexDirection: "column", gap: 6, background: "#E9E4D9", color: "#0B0B0C", borderRadius: 16, padding: 14, textDecoration: "none" }}>
                <span style={{ fontFamily: "var(--font-display), Georgia, serif", fontSize: 22, lineHeight: 1.05 }}>Model Calls</span>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{openCalls ? `${openCalls} open${calls[0]?.min ? ` · from ${money(calls[0].min)}` : ""}` : "None open right now"}</span>
              </Link>
            ) : <span />}
            {/* Bundle = several of THIS partner's own services in one visit. Never other professionals. */}
            <Link href={`${partnerPagePath(r.p.slug!)}/bundle`} style={{ display: "flex", flexDirection: "column", gap: 6, background: "#121214", border: `1px solid ${ACCENT}`, borderRadius: 16, padding: 14, textDecoration: "none", color: "#F4F1EA" }}>
              <span style={{ fontSize: 15, fontWeight: 800 }}>Bundle my booking</span>
              <span style={{ fontSize: 12, color: ACCENT, fontWeight: 800 }}>Several services, one visit</span>
            </Link>
          </div>
        )}

        {r.page.videos.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={eyebrow}>Learn with me</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
              {r.page.videos.map((v) => {
                const info = videoInfo(v.url);
                return (
                  <a key={v.id} href={v.url} target="_blank" rel="noopener noreferrer" style={{ position: "relative", height: 196, borderRadius: 12, overflow: "hidden", textDecoration: "none", color: "#FFF", display: "block", background: "linear-gradient(160deg, #2A2320, #121214)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {info.thumb && <img src={info.thumb} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                    <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.8) 100%)" }} />
                    <span style={{ position: "absolute", top: 8, left: 8, background: "rgba(0,0,0,.6)", borderRadius: 6, padding: "2px 6px", fontSize: 10, fontWeight: 700 }}>{info.site}</span>
                    <span style={{ position: "absolute", left: 8, right: 8, bottom: 8, fontSize: 11, fontWeight: 800, lineHeight: 1.25 }}>{v.title}</span>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {products.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={eyebrow}>Shop</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {products.map((p) => (
                <Link key={p.id} href={`${partnerPagePath(r.p.slug!)}/shop/${p.id}`} style={{ display: "flex", flexDirection: "column", gap: 6, background: "#121214", border: "1px solid #2A2A2E", borderRadius: 14, overflow: "hidden", textDecoration: "none", color: "#F4F1EA" }}>
                  {p.photoUrl
                    ? <Image src={p.photoUrl} alt="" width={240} height={240} style={{ width: "100%", height: "auto", aspectRatio: "1 / 1", objectFit: "cover" }} />
                    : <span style={{ aspectRatio: "1 / 1", background: "linear-gradient(160deg, #2A2320, #121214)", display: "flex", alignItems: "center", justifyContent: "center", padding: 10, textAlign: "center", fontFamily: "var(--font-display), Georgia, serif", fontSize: 16 }}>{p.title}</span>}
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, padding: "0 10px 10px" }}>
                    <span style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.3 }}>{p.title}</span>
                    <span style={{ fontSize: 12, color: "#B8B2A7" }}>{money(p.priceCents)} · {soldOut(p) ? "Sold out" : p.kind === "digital" ? "Instant download" : "Ships to you"}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {r.page.links.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={eyebrow}>Shop &amp; links</span>
            {r.page.links.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer nofollow" style={{ ...tile, padding: "14px" }}>
                <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}><span style={{ fontSize: 14, fontWeight: 700 }}>{l.title}</span>{l.note && <span style={{ fontSize: 12, color: "#B8B2A7" }}>{l.note}</span>}</span>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 17 17 7M9 7h8v8" /></svg>
              </a>
            ))}
          </section>
        )}

        <SaveToPhone name={name.split(" ")[0]} accent={ACCENT} />

        <Link href={PARTNER_APPLY_PATH} style={{ display: "flex", alignItems: "center", gap: 12, border: `1px solid ${ACCENT}`, borderRadius: 16, padding: 14, textDecoration: "none", color: "#F4F1EA" }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}><span style={{ fontSize: 14, fontWeight: 800, color: ACCENT }}>Nearest Partner</span><span style={{ fontSize: 12, color: "#B8B2A7" }}>Want a page like this? Become a partner</span></span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m9 5 7 7-7 7" /></svg>
        </Link>
        <span style={{ fontSize: 12, color: "#8E897F", textAlign: "center" }}>Powered by Nearest</span>
      </main>
    </div>
  );
}

