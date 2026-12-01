import QRCode from "qrcode";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, marketingDropoffs } from "@/db";
import { fieldActor } from "@/lib/team";
import { abs } from "@/lib/public/site";
import { HEADLINES, posterCampaignFor, POSTER_CODE } from "@/lib/placements";

export const metadata = { title: "Poster — print", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Printable community placement poster (2026-12-01): 5 × 7 counter card or 8.5 × 11 poster with the location's own QR,
 * its headline and location code. Owners and their assistants (their own area only). The reward line shows only when
 * the distributor has a poster discount on.
 */
export default async function PlacementPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string }> }) {
  const a = await fieldActor();
  if (!a) redirect("/sign-in");
  const { id } = await params;
  const d = /^[0-9a-f-]{36}$/.test(id) ? await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.id, id) }) : null;
  if (!d || (a.scope !== null && d.ownerId !== a.scope)) notFound();
  const size = (await searchParams).size === "letter" || d.material === "poster_letter" || d.material === "poster_large" ? "letter" : "card";
  const camp = await posterCampaignFor(d.ownerId);
  const qr = await QRCode.toDataURL(abs(`/d/${d.qrCode}`), { margin: 1, width: 800, color: { dark: "#0A0A0A", light: "#FFFFFF" } });
  const big = size === "letter";
  const W = big ? "8.5in" : "5in", H = big ? "11in" : "7in", k = big ? 1.6 : 1;
  const off = camp ? `$${(camp.amountCents / 100).toFixed(0)} off` : "";
  return (
    <div className="printroot" style={{ background: "#fff", minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column", gap: 14, alignItems: "center" }}>
      <style>{`@page { size: ${big ? "letter" : "5in 7in"}; margin: 0 } @media print { .noprint { display: none !important } .printroot { padding: 0 !important } }
        .pface { -webkit-print-color-adjust: exact; print-color-adjust: exact }`}</style>
      <div className="noprint row" style={{ gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <a className={`chip ${size === "card" ? "on" : ""}`} href={`?size=card`}>5 × 7 counter card</a>
        <a className={`chip ${size === "letter" ? "on" : ""}`} href={`?size=letter`}>8.5 × 11 poster</a>
        <span className="xs" style={{ alignSelf: "center" }}>Print with Ctrl+P (Cmd+P on a Mac), “Background graphics” on.</span>
      </div>
      <div className="pface" style={{ width: W, height: H, background: "#0A0A0A", color: "#ECE8E1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: `${0.35 * k}in ${0.3 * k}in`, textAlign: "center", boxShadow: "0 0 0 1px #ddd" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nearest-wordmark.png" alt="Nearest" style={{ width: `${1.9 * k}in`, height: `${0.8 * k}in`, objectFit: "cover" }} />
        <h1 style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontSize: 30 * k, lineHeight: 1.08, margin: 0 }}>{d.headline || HEADLINES[0]}</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 * k }}>
          <span style={{ fontSize: 12 * k, letterSpacing: "0.06em", fontWeight: 700 }}>Hair. Nails. Lashes. Barbering. Beauty &amp; Self-Care.</span>
          <span style={{ fontSize: 11 * k, color: "#C9C5BE" }}>Tell Nearest which services you want available in your area at student-friendly prices.</span>
        </div>
        <div style={{ background: "#fff", padding: 8 * k, borderRadius: 10 * k }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Scan to vote" style={{ width: `${1.9 * k}in`, height: `${1.9 * k}in`, display: "block" }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 * k }}>
          <span style={{ fontWeight: 800, fontSize: 18 * k, letterSpacing: "0.16em" }}>SCAN TO VOTE</span>
          {camp && <span style={{ fontSize: 11 * k }}>Vote and get a GRANTED discount — {off} a service.</span>}
          <span style={{ fontSize: 9.5 * k, letterSpacing: "0.08em", color: "#C9C5BE" }}>High School | College | Trade School</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 8 * k, color: "#9a9a9f" }}>
          <span style={{ fontWeight: 700, color: "#ECE8E1", fontSize: 10 * k }}>usenearest.com</span>
          {camp?.sharedNumber && <span>No camera? Go to usenearest.com/card and enter {camp.sharedNumber.replace(/(\d{4})(?=\d)/g, "$1 ")} · code {POSTER_CODE}</span>}
          <span>{d.locationCode ?? ""}</span>
        </div>
      </div>
    </div>
  );
}
