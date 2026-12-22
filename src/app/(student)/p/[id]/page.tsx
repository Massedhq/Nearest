import Image from "next/image";
import { ServiceVideoButton } from "@/components/ServiceVideoButton";
import { PortfolioViewer } from "@/components/PortfolioViewer";
import { personName } from "@/lib/pro-name";
import { VerifyToBook } from "@/components/VerifyToBook";
import { instagramHandle, tiktokHandle, facebookHandle, instagramUrl, tiktokUrl, facebookUrl, facebookLabel, pinterestHandle, pinterestUrl } from "@/lib/social";
import Link from "next/link";
import { getFlag } from "@/lib/settings";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, lte, sql, ne } from "drizzle-orm";
import { MAX_PRICE_CENTS } from "@/lib/pricing";
import { db, users, bookings, professionalProfiles, proServices, portfolioItems, proHours, proOpenings, cities, reviews, favorites, categories } from "@/db";
import { FavButton } from "@/components/FavButton";
import { ShareProButton } from "@/components/ShareProButton";
import { ensureProSlug, proLink } from "@/lib/connections";
import { nearPoint, miles } from "@/lib/near";
import { requireBrowsingStudent } from "@/lib/student";
import { isAdult } from "@/lib/age";
import { openModelCalls } from "@/lib/search";
import { chicagoNow, label12, money, WEEKDAYS } from "@/lib/time";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";
import { publicReviewMedia } from "@/lib/review-media";
import { ModelCallCard } from "@/components/ModelCallCard";
import { ContributorBadge } from "@/components/ContributorBadge";
import { contributorSince, earnedLabel } from "@/lib/contributor";

export const metadata = { title: "Professional" };

const ASL: Record<string, string> = { basic: "Basic", conversational: "Conversational", fluent: "Fluent" };
const MODE: Record<string, string> = { come_to_me: "Customers come to me", travel: "Travels to you", both: "Come to me or I travel" };

export default async function ProProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notbooked?: string }> }) {
  const { user, finishStep } = await requireBrowsingStudent();
  const notBooked = (await searchParams).notbooked === "1";
  const adult = isAdult(user.dateOfBirth);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await db.query.professionalProfiles.findFirst({
    where: and(eq(professionalProfiles.userId, id), eq(professionalProfiles.reviewStatus, "approved"), eq(professionalProfiles.searchable, true)),
  });
  if (!p) notFound();
  const today = chicagoNow().date;
  const [services, photos, hours, openings, city, calls] = await Promise.all([
    db.select().from(proServices).where(and(eq(proServices.userId, id), eq(proServices.active, true), lte(proServices.priceCents, MAX_PRICE_CENTS), ne(proServices.showOn, "partner"))).orderBy(asc(proServices.sort)),
    db.select().from(portfolioItems).where(eq(portfolioItems.userId, id)).orderBy(desc(portfolioItems.featured), asc(portfolioItems.sort)).limit(15), // 10 photos + 5 videos
    db.select().from(proHours).where(eq(proHours.userId, id)),
    p.vacationMode ? [] : db.select().from(proOpenings).where(and(eq(proOpenings.userId, id), eq(proOpenings.day, today))).orderBy(asc(proOpenings.startTime)),
    p.cityId ? db.query.cities.findFirst({ where: eq(cities.id, p.cityId) }) : null,
    openModelCalls(null, "all", id),
  ]);
  const bookingOpen = (await getFlag("status.bookings")) && !finishStep; // booking needs verification
  const isFav = Boolean(await db.query.favorites.findFirst({ where: and(eq(favorites.studentId, user.id), eq(favorites.proId, id)) }));
  const contributor = await contributorSince(id);
  const [{ n: favCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(favorites).where(eq(favorites.proId, id));
  const here = await nearPoint();
  const away = here ? miles(here, p) : null;
  const ig = instagramHandle(p.instagram), tt = tiktokHandle(p.tiktok), fb = facebookHandle(p.facebook), pin = pinterestHandle(p.pinterest);
  const social = [
    ig && { icon: "insta", label: "Instagram", text: `@${ig}`, href: instagramUrl(ig) },
    tt && { icon: "tiktok", label: "TikTok", text: `@${tt}`, href: tiktokUrl(tt) },
    fb && { icon: "facebook", label: "Facebook", text: facebookLabel(fb), href: facebookUrl(fb) },
    pin && { icon: "pinterest", label: "Pinterest", text: pin, href: pinterestUrl(pin) },
  ].filter(Boolean) as { icon: string; label: string; text: string; href: string }[];
  const revs = await db
    .select({ id: reviews.id, rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt,
      // a client photo shows only if the client allowed sharing AND the pro chose to show it with this review
      photo: sql<string | null>`case when ${bookings.photoStatus} = 'shown' and ${bookings.photoForPortfolio} then ${bookings.photoUrl} end`,
      media: bookings.reviewMedia, mediaConsent: bookings.reviewMediaConsent })
    .from(reviews).innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .where(and(eq(reviews.proId, id), eq(reviews.hidden, false))).orderBy(desc(reviews.createdAt)).limit(20);
  const avg = revs.length ? Math.round((revs.reduce((a, r) => a + r.rating, 0) / revs.length) * 10) / 10 : null;
  const proUser = await db.query.users.findFirst({ where: eq(users.id, p.userId) });
  // Every service category they offer, in Nearest's category order (shown under their name).
  const offers = (await db.selectDistinct({ name: categories.name, sort: categories.sort }).from(proServices).innerJoin(categories, eq(categories.id, proServices.categoryId))
    .where(and(eq(proServices.userId, id), eq(proServices.active, true), lte(proServices.priceCents, MAX_PRICE_CENTS), ne(proServices.showOn, "partner"))).orderBy(asc(categories.sort), asc(categories.name))).map((c) => c.name);
  const who = personName(p.displayName, proUser?.firstName, proUser?.lastName);
  const initials = who.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const langs = (p.languages ?? []).filter((l) => l !== "ASL");

  return (
    <div className="scr">
      <TopBar back="/home" />
      <div className="body" style={{ paddingTop: 0 }}>
        {notBooked && <div className="card small" role="status"><span>Not booked — you backed out before paying, so you weren&apos;t charged. Pick a time again whenever you&apos;re ready.</span></div>}
        <div className="row">
          {p.photoUrl ? <Image src={p.photoUrl} alt="" width={84} height={84} style={{ borderRadius: 42, objectFit: "cover" }} /> : <div className="avatar lg">{initials}</div>}
          <div className="col g4 grow">
            <h1 className="disp h2 row" style={{ gap: 6 }}>{who}<span className="badge" role="img" aria-label="Approved by Nearest" title="Approved by Nearest"><Icon name="shield" /></span></h1>
            {offers.length > 0 && <span className="small" style={{ color: "#D8D2C6" }}>{offers.join(" • ")}</span>}
            {contributor && <ContributorBadge name={who} earned={earnedLabel(contributor)} />}
            {p.businessName && p.businessName !== who && <span className="row small" style={{ gap: 8 }}>{p.logoUrl && <Image src={p.logoUrl} alt={`${p.businessName} logo`} width={24} height={24} style={{ borderRadius: 5, objectFit: "cover" }} />}<span className="b">{p.businessName}</span></span>}
          </div>
          <FavButton proId={id} on={isFav} size={44} count={favCount} />
          <ShareProButton proId={id} proName={p.businessName ?? "This professional"} link={proLink((await ensureProSlug(id)) ?? id)} compact />
        </div>
        {social.length > 0 && (
          <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
            {social.map((x) => (
              <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.businessName} on ${x.label}`} title={x.text}
                className="col" style={{ alignItems: "center", gap: 4, textDecoration: "none", color: "inherit" }}>
                <span className="iconbtn" style={{ width: 48, height: 48, ...(x.icon === "insta" ? { background: "linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)", color: "#fff", borderColor: "transparent" } : {}) }}><Icon name={x.icon} /></span>
                <span className="xs">{x.label}</span>
              </a>
            ))}
          </div>
        )}
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          <span className="tag"><Icon name="star" size="s" /> {avg ? `${avg} • ${revs.length} verified review${revs.length === 1 ? "" : "s"}` : "New Professional"}</span>
          <span className="tag"><Icon name="pin" size="s" /> {away != null ? `${away} mi away` : city?.name}</span>
          {p.aslLevel !== "none" && <span className="tag"><Icon name="hand" size="s" /> ASL — {ASL[p.aslLevel]}</span>}
          {p.textCommunication && <span className="tag"><Icon name="msg" size="s" /> Text</span>}
          {langs.map((l) => <span key={l} className="tag">{l}</span>)}
        </div>
        {p.serviceMode && <div className="row small muted"><Icon name={p.serviceMode === "travel" ? "car" : "store"} size="s" /><span>{MODE[p.serviceMode]}{p.travelRadiusMi ? ` • up to ${p.travelRadiusMi} mi` : ""}</span></div>}

        {openings.length > 0 && (
          <div className="card warn"><div className="row"><Icon name="bolt" /><span className="b grow">Available today</span></div><span className="small">{openings.map((o) => label12(o.startTime)).join(" • ")}</span></div>
        )}

        {photos.length > 0 && (
          <>
            <h3 className="eyebrow p">Portfolio</h3>
            <PortfolioViewer bookingOpen={bookingOpen} photos={photos.map((ph) => {
              const svc = ph.serviceId ? services.find((x) => x.id === ph.serviceId) : undefined;
              const blocked = svc?.adultsOnly && !adult;
              return { id: ph.id, url: ph.url, kind: ph.kind, durationSec: ph.durationSec, more: ph.lookPhotos, lookVideo: ph.lookVideoUrl, lookVideoSec: ph.lookVideoSec, serviceName: svc ? `${svc.name}${svc.adultsOnly ? " (18+)" : ""}` : null, price: svc ? money(svc.priceCents) : null, bookHref: svc && !blocked ? `/book/${svc.id}` : null };
            })} />
          </>
        )}

        <h3 className="eyebrow p">About</h3>
        <p className="p muted" style={{ whiteSpace: "pre-line" }}>{p.bio}</p>

        <h3 className="eyebrow p" id="services" style={{ scrollMarginTop: 80 }}>Services</h3>
        <div className="col" style={{ gap: 0 }}>
          {services.map((s) => (
            <div key={s.id} className="item">{s.photoUrl && <Image src={s.photoUrl} alt={s.name} width={48} height={48} style={{ borderRadius: 8, objectFit: "cover", flex: "none" }} />}<div className="grow"><div className="b">{s.name}{s.adultsOnly && <span className="tag warn" style={{ marginLeft: 8 }}>18+</span>}{s.forKids && <span className="tag" style={{ marginLeft: 8 }}>Kids</span>}</div><div className="small muted">{money(s.priceCents)} • {s.durationMin} min</div>{s.videoUrl && <ServiceVideoButton url={s.videoUrl} name={s.name} bookHref={bookingOpen && !(s.adultsOnly && !adult) ? `/book/${s.id}` : null} />}{(s.addons ?? []).length > 0 && <div className="xs muted" style={{ marginTop: 2 }}>Add-ons: {(s.addons ?? []).map((a) => `${a.name} +${money(a.priceCents)}`).join(" • ")}</div>}</div>{s.adultsOnly && !adult ? <button className="btn dis sm" type="button" disabled title="You must be 18 or older to book this service">18+ only</button> : bookingOpen ? <Link className="btn sm" href={`/book/${s.id}`}>Book</Link> : finishStep ? <VerifyToBook href={finishStep} /> : <button className="btn dis sm" type="button" disabled>Book</button>}</div>
          ))}
        </div>
        {!finishStep && !bookingOpen && <p className="xs muted p">Booking is paused right now.</p>}

        {calls.length > 0 && (
          <>
            <h3 className="eyebrow p">Model calls</h3>
            {calls.map((c) => <ModelCallCard key={c.call.id} c={c} showPro={false} />)}
          </>
        )}

        {revs.length > 0 && (
          <>
            <h3 className="eyebrow p">Verified booking reviews</h3>
            {revs.map((r) => (
              <div key={r.id} className="card">
                <div className="row between"><span className="stars" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span style={{ opacity: 0.3 }}>{"★".repeat(5 - r.rating)}</span></span><span className="xs muted">{r.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}</span></div>
                {r.body && <p className="p small">{r.body}</p>}
                {r.photo && !publicReviewMedia(r.media, r.mediaConsent).some((m) => m.url === r.photo) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.photo} alt="The client's finished look" style={{ width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 12 }} />
                )}
                {publicReviewMedia(r.media, r.mediaConsent).length > 0 && (
                  <div className="col" style={{ gap: 8 }}>
                    {publicReviewMedia(r.media, r.mediaConsent).filter((m) => m.kind === "video").map((m) => <video key={m.id} src={m.url} controls playsInline preload="metadata" style={{ width: "100%", maxHeight: 360, borderRadius: 12, background: "#111" }} />)}
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      {publicReviewMedia(r.media, r.mediaConsent).filter((m) => m.kind === "image").map((m) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <a key={m.id} href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt="From this appointment" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 10 }} /></a>
                      ))}
                    </div>
                    <span className="xs muted">Photos from the professional, shared with the client&apos;s OK</span>
                  </div>
                )}
                <span className="badge xs"><Icon name="check" size="s" /> Verified Booking</span>
              </div>
            ))}
          </>
        )}

        <h3 className="eyebrow p">Hours</h3>
        <div className="card small">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const h = hours.find((x) => x.kind === "regular" && x.weekday === d);
            const a = hours.find((x) => x.kind === "after_school" && x.weekday === d);
            return <div key={d} className="row between"><span>{WEEKDAYS[d]}</span><span className={h || a ? "" : "muted"}>{h ? `${label12(h.startTime)} – ${label12(h.endTime)}` : a ? "" : "Closed"}{a ? `${h ? " • a" : "A"}fter school ${label12(a.startTime)}–${label12(a.endTime)}` : ""}</span></div>;
          })}
        </div>
      </div>
    </div>
  );
}
