/** The photo home page design (2026-12-31, owner upload) — shown only when Admin → Supporters → Home page design = Photo. */
import Image from "next/image";
import Link from "next/link";
import { SupporterAvatar } from "@/components/SupporterAvatar";
import { previewPlaceholders, publishedSupporters } from "@/lib/supporters";
import { publicCommunitySupporters } from "@/lib/community-supporters";
import { BusinessTile } from "@/components/BusinessTile";
import { JsonLd } from "@/components/public/JsonLd";
import { Icon } from "@/components/Icon";
import { CreateAccountSheet } from "@/components/CreateAccountSheet";
import { homeSupportersOn } from "@/lib/home-supporters";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, LOGO_PATH, SAME_AS, SUPPORT_EMAIL, abs } from "@/lib/public/site";

export async function PhotoHome() {
  // Educator endorsements: only real, published supporters on the live site. None published → the section is hidden.
  // Development / preview builds show labeled initials placeholders so the layout can be checked.
  const real = (await homeSupportersOn()) ? await publishedSupporters().catch(() => []) : [];
  const all = real.length ? real : previewPlaceholders();
  const circles = all.slice(0, 6); // up to six faces on the homepage; everyone is on /supporters
  const sample = !real.length && circles.length > 0;
  // Community businesses that support Nearest (2026-12-02): published only; hidden until there's at least one.
  const businesses = await publicCommunitySupporters(50).catch(() => []);
  const tiles = businesses.slice(0, 6);
  // 2026-12-31 (owner): home page = the owner's design (photo header, three doors, feature row, Create Account).
  const showSupporters = await homeSupportersOn();
  const cap = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /><path d="M22 9v6" /></svg>;
  const people = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="8" r="3" /><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="5" cy="9.5" r="2.2" /><path d="M1.5 18c.3-2.3 1.7-4 3.5-4.4" /><circle cx="19" cy="9.5" r="2.2" /><path d="M22.5 18c-.3-2.3-1.7-4-3.5-4.4" /></svg>;
  const scissors = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="6" cy="18" r="3" /><circle cx="18" cy="18" r="3" /><path d="M8.2 16 17 3M15.8 16 7 3" /></svg>;
  const tag = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.4" /></svg>;
  const chev = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>;
  const door = (href: string, cls: string, icon: React.ReactNode, title: string, line: string) => (
    <Link href={href} className={`hm-door ${cls}`}><span className="hm-ic">{icon}</span><span className="hm-txt"><b>{title}</b><span>{line}</span></span><span className="hm-chev">{chev}</span></Link>
  );
  return (
    <div className="scr hm">
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, alternateName: `Nearest — ${SITE_TAGLINE}`, url: SITE_URL, logo: abs(LOGO_PATH), sameAs: SAME_AS,
          contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL }] },
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, alternateName: ["usenearest", "usenearest.com", "Use Nearest", "Nearest app"], url: SITE_URL, publisher: { "@id": `${SITE_URL}/#organization` } },
      ]} />
      <span className="hm-arc hm-arc-l" aria-hidden="true" /><span className="hm-arc hm-arc-r" aria-hidden="true" />
      <header className="hm-hero">
        <div className="hm-pic"><Image src="/home/hero.webp" alt="Nearest — students with their new looks" width={1086} height={424} priority sizes="(max-width: 560px) 100vw, 560px" className="hm-photo" /></div>
        <div className="hm-head">
          <h1 className="disp">The destination for <br /><span className="nw">student-priced services.</span><span className="sr-only"> Nearest — Student Beauty, Wellness &amp; Self-Care Booking Platform</span></h1>
          <span className="hm-rule" aria-hidden="true" />
          <p>Beauty, grooming and wellness. Book local professionals at student-friendly prices.</p>
        </div>
      </header>
      <div className="body hm-body">
        {door("/browse?who=student", "hm-cream", cap, "I am a student", "Access exclusive student prices, local professionals, model calls and student rewards.")}
        {door("/browse?who=public", "", people, "I am not a student", "Discover model calls, experience new services and support the growth of local professionals.")}
        {door("/browse?who=pro", "", scissors, "I am a professional", "Build your portfolio. Grow your clientele. Discover professional classes.")}
        <div className="hm-feats" aria-label="What Nearest offers">
          <span><Icon name="cal" />Book Services</span>
          <span><Icon name="school" />Model Calls</span>
          <span><Icon name="users" />Hands-On Training</span>
          <span>{tag}Student Pricing</span>
        </div>
        <CreateAccountSheet />
        <p className="hm-signin">Already have an account? <Link href="/sign-in">Sign in</Link></p>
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
    </div>
  );
}
