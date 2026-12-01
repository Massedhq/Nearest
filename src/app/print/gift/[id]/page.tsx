import QRCode from "qrcode";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, giftLinks } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";

export const metadata = { title: "Parent Gift card — print", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Printable NEAREST GRANTED Parent Gift Referral card (2026-12-01) — front and back, 3.5 × 2 in, black / cream / silver,
 * the official Nearest logos. Main owner only. The QR is the gift link (never the number or security code).
 */
export default async function GiftPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const l = /^[0-9a-f-]{36}$/.test(id) ? (await db.select().from(giftLinks).where(eq(giftLinks.id, id)).limit(1))[0] : null;
  if (!l) notFound();
  const qr = await QRCode.toDataURL(abs(`/g/${l.code}`), { margin: 1, width: 600, color: { dark: "#0A0A0A", light: "#F4EFE8" } });
  const silver = { background: "linear-gradient(180deg,#FFFFFF 0%,#C9C9CC 45%,#8E8E93 55%,#E6E6E8 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;
  return (
    <div className="printroot" style={{ background: "#fff", color: "#0A0A0A", minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column", gap: 18, alignItems: "center" }}>
      <style>{`@page { margin: 0.4in } @media print { .noprint { display: none !important } .printroot { padding: 0 !important } }
        .gface { width: 3.5in; height: 2in; border-radius: 0.14in; overflow: hidden; position: relative; box-shadow: 0 0 0 1px #ddd; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact }`}</style>
      <p className="noprint small" style={{ margin: 0, maxWidth: 520, textAlign: "center" }}>Front and back of the Parent Gift card ({l.label}). Print at 100% on card stock, or send this page to your printer as a guide. The QR opens the gift for this card run.</p>
      <div className="gface" style={{ background: "#0A0A0A", color: "#ECE8E1", gap: 2, padding: "0.12in" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nearest-wordmark.png" alt="Nearest" style={{ width: "1.6in", height: "0.72in", objectFit: "cover" }} />
        <span style={{ ...silver, fontWeight: 800, letterSpacing: "0.28em", fontSize: 15 }}>GRANTED</span>
        <span style={{ letterSpacing: "0.2em", fontSize: 7.5, color: "#C9C9CC" }}>PARENT GIFT REFERRAL</span>
        <span style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontSize: 10, marginTop: 4 }}>A free-service gift for your student.</span>
        <span style={{ fontSize: 7, color: "#9a9a9f" }}>Beauty, booked near you.</span>
      </div>
      <div className="gface" style={{ background: "#F4EFE8", color: "#0A0A0A", flexDirection: "row", gap: "0.14in", padding: "0.14in" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", gap: 3, flex: 1 }}>
          <span style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontWeight: 700, fontSize: 11 }}>A GIFT FOR YOUR STUDENT</span>
          <span style={{ fontSize: 6.5, letterSpacing: "0.08em" }}>High School | College | Trade School</span>
          <span style={{ fontWeight: 800, fontSize: 10, letterSpacing: "0.14em", marginTop: 4 }}>SCAN. VOTE. CLAIM.</span>
          <span style={{ fontSize: 6.5, lineHeight: 1.3 }}>Create your Nearest account to receive your free-service gift.</span>
          <span style={{ fontSize: 7, fontWeight: 700, marginTop: 2 }}>usenearest.com</span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Scan to vote and claim" style={{ width: "1.2in", height: "1.2in" }} />
      </div>
      <p className="noprint xs" style={{ margin: 0 }}>To print: Ctrl+P (Cmd+P on a Mac). Turn on “Background graphics” so the black side prints.</p>
    </div>
  );
}
