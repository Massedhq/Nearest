import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { SupporterAvatar } from "@/components/SupporterAvatar";
import { previewPlaceholders, publishedSupporters } from "@/lib/supporters";
import { publicCommunitySupporters } from "@/lib/community-supporters";
import { BusinessTile } from "@/components/BusinessTile";
import { JsonLd } from "@/components/public/JsonLd";
import { pageMeta } from "@/lib/public/meta";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, LOGO_PATH, SAME_AS, SUPPORT_EMAIL, abs } from "@/lib/public/site";

export const metadata = pageMeta(
  "Nearest — Student Beauty, Wellness & Self-Care Booking Platform",
  "Nearest (usenearest.com) helps high school, college, trade school and online students book independent beauty, grooming, wellness and self-care professionals near them at student-friendly prices.",
  "/",
  { title: { absolute: "Nearest — Student Beauty, Wellness & Self-Care Booking Platform" } },
);

export default async function Welcome() {
  const { userId } = await auth();
  if (userId) redirect("/go");
  // Educator endorsements: only real, published supporters on the live site. None published → the section is hidden.
  // Development / preview builds show labeled initials placeholders so the layout can be checked.
  const real = await publishedSupporters().catch(() => []);
  const all = real.length ? real : previewPlaceholders();
  const circles = all.slice(0, 6); // up to six faces on the homepage; everyone is on /supporters
  const sample = !real.length && circles.length > 0;
  // Community businesses that support Nearest (2026-12-02): published only; hidden until there's at least one.
  const businesses = await publicCommunitySupporters(50).catch(() => []);
  const tiles = businesses.slice(0, 6);
  return (
    <div className="scr">
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, alternateName: `Nearest — ${SITE_TAGLINE}`, url: SITE_URL, logo: abs(LOGO_PATH), sameAs: SAME_AS,
          contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL }] },
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, alternateName: ["usenearest", "usenearest.com", "Use Nearest", "Nearest app"], url: SITE_URL, publisher: { "@id": `${SITE_URL}/#organization` } },
      ]} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: "0 22px" }}>
        <h1 style={{ margin: 0, width: "100%", display: "flex", justifyContent: "center" }}>
          <Image src="/brand/nearest-wordmark.png" alt="Nearest" width={380} height={253} priority style={{ width: "100%", maxWidth: 380, height: "auto" }} />
          <span className="sr-only"> — Student Beauty, Wellness &amp; Self-Care Booking Platform</span>
        </h1>
        <p className="disp" style={{ fontSize: 24, textAlign: "center", margin: "-8px 0 0", fontStyle: "italic" }}>The destination for student-priced services.</p>
        <p className="muted small" style={{ textAlign: "center", margin: "14px 0 0", maxWidth: 290 }}>
          Beauty, grooming and wellness. Book local professionals at student-friendly prices.
        </p>
      </div>
      <div className="body" style={{ flex: "none", gap: 12 }}>
        {/* 2026-12-23 (owner): two doors — students (student prices) and everyone else (look at Model Calls; an account is needed only to book). Owner's wording. */}
        <Link href="/sign-up" className="door door-on">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 9.5 12 5l10 4.5L12 14z"/><path d="M6.5 11.7V16c0 1.3 2.5 2.7 5.5 2.7s5.5-1.4 5.5-2.7v-4.3"/></svg>
          <span className="door-t">I am a student</span>
          <span className="door-p">Access exclusive student prices, local professionals, model calls and student rewards.</span>
          <span className="door-a" aria-hidden="true">→</span>
        </Link>
        <Link href="/calls" className="door">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8.5" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 19c.6-3 3-4.8 6-4.8s5.4 1.8 6 4.8"/><path d="M14.6 14.4c.5-.1.9-.2 1.4-.2 3 0 5.4 1.8 6 4.8"/></svg>
          <span className="door-t">I am not a student</span>
          <span className="door-p">Discover model calls, experience new services and support the growth of local professionals.</span>
          <span className="door-a" aria-hidden="true">→</span>
        </Link>
        <p className="small muted" style={{ textAlign: "center", margin: "2px 0 0" }}>Already have an account? <Link className="link" href="/sign-in">Sign in</Link></p>
        <p className="small muted" style={{ textAlign: "center", margin: 0 }}>Are you a professional? <Link className="link" href="/pro/sign-up">Join our network <span aria-hidden="true">→</span></Link></p>
        {circles.length > 0 && (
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
        {tiles.length > 0 && (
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
