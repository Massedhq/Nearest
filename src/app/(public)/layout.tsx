import { PublicShell } from "@/components/public/PublicShell";
import { JsonLd } from "@/components/public/JsonLd";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, LOGO_PATH, SAME_AS, SUPPORT_EMAIL, abs } from "@/lib/public/site";
import "./public.css";

/** Public resource center: anonymous, server-rendered, indexable. The app's own screens use their own layouts. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // LIVE MAP in the main navigation once the owner makes Nearest LIVE public (Rules & Settings → live.public).
  const live = await (async () => { try { return (await (await import("@/lib/settings")).getSettings())["live.public"] === true && (await (await import("@/lib/relay-switch")).relayOn()); } catch { return false; } })();
  return (
    <PublicShell live={live}>
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, alternateName: `Nearest — ${SITE_TAGLINE}`, url: SITE_URL, logo: abs(LOGO_PATH), sameAs: SAME_AS,
          contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL }] },
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, alternateName: ["usenearest", "usenearest.com", "Use Nearest", "Nearest app"], url: SITE_URL, publisher: { "@id": `${SITE_URL}/#organization` } },
      ]} />
      {children}
    </PublicShell>
  );
}
