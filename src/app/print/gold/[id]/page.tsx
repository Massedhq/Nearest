import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, nearestCardBatches } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";

export const metadata = { title: "GRANTED Gold card — print", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Printable GRANTED Gold pass-along card (2026-12-01): front and back, 3.5 × 2 in, metallic gold with black, the
 * official Nearest wordmark. Main owner only. The QR is the card's own /gc/ link (never the number or code).
 */
export default async function GoldPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const k = /^[0-9a-f-]{36}$/.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  if (!k || k.purpose !== "gold" || !k.passCode) notFound();
  const qr = await QRCode.toDataURL(abs(`/gc/${k.passCode}`), { margin: 1, width: 600, color: { dark: "#0A0A0A", light: "#F3E3B0" } });
  const gold = "linear-gradient(135deg,#8A6A1F 0%,#E9CF7E 22%,#B8902F 45%,#F6E7B2 62%,#A47C26 82%,#E1C26B 100%)";
  const ink = "#0A0A0A";
  return (
    <div className="printroot" style={{ background: "#fff", color: ink, minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column", gap: 18, alignItems: "center" }}>
      <style>{`@page { margin: 0.4in } @media print { .noprint { display: none !important } .printroot { padding: 0 !important } }
        .gface { width: 3.5in; height: 2in; border-radius: 0.14in; overflow: hidden; box-shadow: 0 0 0 1px #ddd; display: flex; align-items: center; justify-content: center; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact }`}</style>
      <p className="noprint small" style={{ margin: 0, maxWidth: 520, textAlign: "center" }}>Front and back of {k.passLabel}. Send this to your printer as the guide for a metallic gold card (the gradient here stands in for the foil). The QR is this card&apos;s own.</p>
      <div className="gface" style={{ background: gold, flexDirection: "column", gap: 3, padding: "0.14in" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nearest-wordmark-dark.png" alt="Nearest" style={{ width: "1.5in", height: "0.5in", objectFit: "contain" }} />
        <span style={{ fontWeight: 800, letterSpacing: "0.3em", fontSize: 15 }}>GRANTED GOLD</span>
        <span style={{ letterSpacing: "0.18em", fontSize: 7 }}>STUDENT PASS-ALONG CARD</span>
        <span style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontSize: 10, marginTop: 3 }}>A free service for you — then pass it on.</span>
      </div>
      <div className="gface" style={{ background: ink, color: "#F3E3B0", flexDirection: "row", gap: "0.14in", padding: "0.14in" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", gap: 3, flex: 1 }}>
          <span style={{ fontWeight: 800, fontSize: 10, letterSpacing: "0.12em" }}>SCAN. VOTE. CLAIM.</span>
          <span style={{ fontWeight: 800, fontSize: 9, letterSpacing: "0.12em" }}>PASS IT ON.</span>
          <span style={{ fontSize: 6.5, lineHeight: 1.3, color: "#E8DDBE" }}>Vote, then create your free Nearest account to receive a free-service voucher. Then give this card to another student.</span>
          <span style={{ fontSize: 6, letterSpacing: "0.06em", color: "#C9BC93" }}>High School | College | Trade School</span>
          <span style={{ fontSize: 7, fontWeight: 700 }}>usenearest.com</span>
          <span style={{ fontSize: 5.5, color: "#9C916F" }}>{k.passLabel} · {(k.sharedNumber ?? "").replace(/(\d{4})(?=\d)/g, "$1 ")} · {k.sharedCode}</span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Scan to vote and claim" style={{ width: "1.15in", height: "1.15in", borderRadius: 4 }} />
      </div>
      <p className="noprint xs" style={{ margin: 0 }}>To print: Ctrl+P (Cmd+P on a Mac) with “Background graphics” on.</p>
    </div>
  );
}
