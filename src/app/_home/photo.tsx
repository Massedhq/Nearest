/**
 * The photo home pages (owner's mockups, 2027-01-01). One file, three designs the owner switches between in Admin → Supporters:
 *  - "photo"  = dark, original logo over the six-person photo, three wide doors, four benefits, Sign in (the default).
 *  - "campus" = cream page, four students outdoors, left-aligned headline, cream + two black doors, four benefits, Sign in.
 *  - "studio" = dark, six-person group photo, "Student-Priced Beauty & Grooming", three square door tiles, six service photos, bottom bar.
 * Photos always show whole (height auto) — never stretched or cropped by CSS. The logo is always the ORIGINAL file laid on top.
 */
import Image from "next/image";
import Link from "next/link";
import { SupporterAvatar } from "@/components/SupporterAvatar";
import { previewPlaceholders, publishedSupporters } from "@/lib/supporters";
import { publicCommunitySupporters } from "@/lib/community-supporters";
import { BusinessTile } from "@/components/BusinessTile";
import { JsonLd } from "@/components/public/JsonLd";
import { Icon } from "@/components/Icon";
import { HomeTracker } from "@/components/HomeTracker";
import { BRAND } from "@/lib/brand";
import { homeSupportersOn } from "@/lib/home-supporters";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, LOGO_PATH, SAME_AS, SUPPORT_EMAIL, abs } from "@/lib/public/site";

export type PhotoVariant = "photo" | "campus" | "studio";

export async function PhotoHome({ variant = "photo" }: { variant?: PhotoVariant } = {}) {
  // Educator endorsements: only real, published supporters on the live site. None published → the section is hidden.
  // Development / preview builds show labeled initials placeholders so the layout can be checked.
  const real = (await homeSupportersOn()) ? await publishedSupporters().catch(() => []) : [];
  const all = real.length ? real : previewPlaceholders();
  const circles = all.slice(0, 6); // up to six faces on the homepage; everyone is on /supporters
  const sample = !real.length && circles.length > 0;
  // Community businesses that support Nearest (2026-12-02): published only; hidden until there's at least one.
  const businesses = await publicCommunitySupporters(50).catch(() => []);
  const tiles = businesses.slice(0, 6);
  // Home page = the owner's approved design (photo header, three doors, four benefits, Sign in — no Create Account button).
  const showSupporters = await homeSupportersOn();
  const cap = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /><path d="M22 9v6" /></svg>;
  const people = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="8" r="3" /><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="5" cy="9.5" r="2.2" /><path d="M1.5 18c.3-2.3 1.7-4 3.5-4.4" /><circle cx="19" cy="9.5" r="2.2" /><path d="M22.5 18c-.3-2.3-1.7-4-3.5-4.4" /></svg>;
  const scissors = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="6" cy="18" r="3" /><circle cx="18" cy="18" r="3" /><path d="M8.2 16 17 3M15.8 16 7 3" /></svg>;
  const tag = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.4" /></svg>;
  const chev = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>;
  const door = (href: string, cls: string, icon: React.ReactNode, title: string, line: string) => (
    <Link href={href} className={`hm-door ${cls}`}><span className="hm-ic">{icon}</span><span className="hm-txt"><b>{title}</b><span>{line}</span></span><span className="hm-chev">{chev}</span></Link>
  );
  const search = <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
  const person = <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></svg>;
  const circleChev = <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="12" r="10" /><path d="m10.5 8 4 4-4 4" /></svg>;
  const tile = (href: string, cls: string, icon: React.ReactNode, title: string) => (
    <Link href={href} className={`hm-tile ${cls}`}><span className="hm-tic">{icon}</span><b>{title}</b><span className="hm-tchev">{circleChev}</span></Link>
  );
  return (
    <div className={`scr hm ${variant === "photo" ? "hm-main" : `hm-${variant}`}`}>
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, alternateName: `Nearest — ${SITE_TAGLINE}`, url: SITE_URL, logo: abs(LOGO_PATH), sameAs: SAME_AS,
          contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL }] },
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, alternateName: ["usenearest", "usenearest.com", "Use Nearest", "Nearest app"], url: SITE_URL, publisher: { "@id": `${SITE_URL}/#organization` } },
      ]} />
      <HomeTracker />
      {variant === "studio" ? (
        <>
          <header className="hm-hero">
            <div className="hm-pic">
              <Image src="/home/studio.webp" alt="Six Nearest students with fresh hair, lashes, brows and makeup" width={1024} height={778} priority sizes="(max-width: 560px) 100vw, 560px" className="hm-photo" />
              <Image src={BRAND.logo.pearl} alt="Nearest" width={902} height={509} priority className="hm-logo" />
              <span className="hm-tools">
                <Link href="/locations" aria-label="Find your city">{search}</Link>
                <Link href="/sign-in" aria-label="Sign in">{person}</Link>
              </span>
            </div>
            <div className="hm-head">
              <h1 className="disp">Student-Priced<br />Beauty &amp; Grooming<span className="sr-only"> — Nearest, the student beauty, wellness &amp; self-care booking platform</span></h1>
              <span className="hm-rule" aria-hidden="true" />
              <p className="hm-kicker">Book local professionals <i>•</i> Classes <i>•</i> Model calls</p>
            </div>
          </header>
          <div className="body hm-body">
            <div className="hm-tiles">
              {tile("/browse?who=student", "hm-cream", cap, "I am a student")}
              {tile("/browse?who=public", "", people, "I am not a student")}
              {tile("/browse?who=pro", "", scissors, "I am a professional")}
            </div>
            <div className="hm-svcs" aria-label="Services">
              {SERVICES.map(([slug, label]) => (
                <Link key={slug} href="/student-beauty-services" className="hm-svc">
                  <Image src={`/home/svc-${slug}.webp`} alt={label} width={134} height={130} sizes="80px" />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          {variant === "photo" && <><span className="hm-arc hm-arc-l" aria-hidden="true" /><span className="hm-arc hm-arc-r" aria-hidden="true" /><span className="hm-arc hm-arc-l2" aria-hidden="true" /><span className="hm-arc hm-arc-r2" aria-hidden="true" /></>}
          <header className="hm-hero">
            <div className="hm-pic">
              {variant === "campus"
                ? <Image src="/home/campus.webp" alt="Four Nearest students outside on campus" width={1024} height={790} priority sizes="(max-width: 560px) 100vw, 560px" className="hm-photo" />
                : <Image src={BRAND.photo.six.src} alt="Six Nearest students with fresh hair, lashes, brows and makeup" width={BRAND.photo.six.width} height={BRAND.photo.six.height} priority sizes="(max-width: 560px) 100vw, 560px" className="hm-photo" />}
              <Image src={BRAND.logo.pearl} alt="Nearest" width={902} height={509} priority className="hm-logo" />
              {variant === "campus" && <span className="hm-tools"><Link href="/locations" aria-label="Find your city">{search}</Link></span>}
            </div>
            <div className="hm-head">
              {variant === "campus"
                ? <h1>The destination for<br /><b>student-priced</b> services.<span className="sr-only"> Nearest — Student Beauty, Wellness &amp; Self-Care Booking Platform</span></h1>
                : <h1 className="disp">The destination for <br /><span className="nw">student-priced services.</span><span className="sr-only"> Nearest — Student Beauty, Wellness &amp; Self-Care Booking Platform</span></h1>}
              {variant === "photo" && <span className="hm-rule" aria-hidden="true" />}
              <p>Beauty, grooming and wellness. Book local<br />professionals at student-friendly prices.</p>
              {variant === "campus" && <span className="hm-rule" aria-hidden="true" />}
            </div>
          </header>
          <div className="body hm-body">
        {door("/browse?who=student", "hm-cream", cap, "I am a student", "Access exclusive student prices, local professionals, model calls and student rewards.")}
        {door("/browse?who=public", "", people, "I am not a student", "Discover model calls, experience new services and support the growth of local professionals.")}
        {door("/browse?who=pro", "", scissors, "I am a professional", "Build your portfolio. Grow your clientele. Discover professional classes.")}
        <div className="hm-feats" aria-label="What Nearest offers">
          <span><Icon name="cal" /><em>Book Services</em></span>
          <span><Icon name="school" /><em>Model Calls</em></span>
          <span><Icon name="users" /><em>Hands-On Training</em></span>
          <span>{tag}<em>Student Pricing</em></span>
        </div>
        <p className="hm-signin">Already have an account? <Link href="/sign-in">Sign in</Link></p>
          </div>
        </>
      )}
      <div className="body hm-body hm-foot">
        {showSupporters && circles.length > 0 && (
          <section aria-label="Our supporters" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, margin: "18px 0 6px" }}>
            <div className="row" style={{ gap: 6, justifyContent: "center", flexWrap: "nowrap" }}>
              {circles.map((c) => (
                <Link key={c.id} href={`/supporters#s-${c.id}`} aria-label={`${c.name} — read their statement`} style={{ textDecoration: "none" }}>
                  <SupporterAvatar id={c.id} portrait={c.portrait} initials={c.initials} size={46} />
                </Link>
              ))}
            </div>
            <Link className="small" href="/supporters" style={{ color: "#C9C4BA", textDecoration: "none" }}>{all.length > 6 ? `Meet all ${all.length} supporters` : "Meet our supporters"} <span aria-hidden="true">→</span></Link>
            {sample && <span className="xs muted">Sample profiles · Concept only</span>}
          </section>
        )}
        {showSupporters && tiles.length > 0 && (
          <section aria-label="Community businesses that support Nearest" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, margin: "10px 0 6px" }}>
            <h2 className="disp" style={{ fontSize: 22, textAlign: "center" }}>Community businesses that support Nearest</h2>
            <div className="row" style={{ gap: 6, justifyContent: "center", flexWrap: "nowrap" }}>
              {tiles.map((b) => (
                <Link key={b.id} href={`/supporters?tab=businesses#b-${b.id}`} aria-label={`${b.name}${b.place ? ` — ${b.place}` : ""}`} style={{ textDecoration: "none" }}>
                  <BusinessTile logo={b.logo} initials={b.initials} size={46} />
                </Link>
              ))}
            </div>
            <Link className="small" href="/supporters?tab=businesses" style={{ color: "#C9C4BA", textDecoration: "none" }}>{businesses.length > 6 ? `Meet all ${businesses.length} community supporters` : "Meet our community supporters"} <span aria-hidden="true">→</span></Link>
          </section>
        )}
        <p className="xs muted" style={{ textAlign: "center", margin: "6px 0 0" }}>By continuing you agree to the Nearest <Link className="link" href="/terms" style={{ fontSize: "inherit" }}>Terms</Link> and <Link className="link" href="/privacy" style={{ fontSize: "inherit" }}>Privacy Policy</Link>.</p>
        <p className="xs muted" style={{ textAlign: "center", margin: "10px auto 0", maxWidth: 340, lineHeight: 1.5 }}>
          <strong>Nearest</strong> (usenearest.com) is a booking platform where verified students book independent beauty, grooming, wellness and
          self-care professionals near them — hair, braids, barbers, lashes, nails, brows, makeup and more — at student-friendly prices.
          Professionals list their services free and get booked by students nearby.
        </p>
        <nav aria-label="Learn about Nearest" className="xs" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 14px", margin: "2px 0 0" }}>
          <Link className="link" href="/about-nearest" style={{ fontSize: "inherit" }}>About Nearest</Link>
          <Link className="link" href="/student-beauty-services" style={{ fontSize: "inherit" }}>For students</Link>
          <Link className="link" href="/for-professionals" style={{ fontSize: "inherit" }}>For professionals</Link>
          <Link className="link" href="/locations" style={{ fontSize: "inherit" }}>Locations</Link>
          <Link className="link" href="/resources" style={{ fontSize: "inherit" }}>Resources</Link>
          <Link className="link" href="/faq" style={{ fontSize: "inherit" }}>FAQ</Link>
        </nav>
      </div>
      {variant === "studio" && <div className="hm-barspace" aria-hidden="true" />}
      {variant === "studio" && (
        <nav className="hm-bar" aria-label="Nearest">
          <Link href="/" className="on" aria-current="page"><Icon name="home" /><span>Home</span></Link>
          <Link href="/browse?who=student&from=bar"><Icon name="cal" /><span>Book</span></Link>
          <Link href="/browse?who=pro&from=bar"><Icon name="grid" /><span>Classes</span></Link>
          <Link href="/vote">{tag}<span>Rewards</span></Link>
          <Link href="/locations"><Icon name="pin" /><span>Nearby</span></Link>
        </nav>
      )}
    </div>
  );
}

const SERVICES: [string, string][] = [["hair", "Hair"], ["nails", "Nails"], ["lashes", "Lashes"], ["barber", "Barber"], ["facials", "Facials"], ["wellness", "Wellness"]];
