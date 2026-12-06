import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, nearestCardBatches } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";

export const metadata = { title: "GRANTED Black Card — print", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Printable GRANTED Gold pass-along card (2026-12-01): front and back, 3.5 × 2 in, metallic gold with black, the
 * official Nearest wordmark. Main owner only. NO QR (owner, 2026-12-04): the card is TAP ONLY — its NFC chip carries
 * usenearest.com/live?card=<code> (shown here for whoever programs the chip; never printed on the card).
 */
export default async function GoldPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const k = /^[0-9a-f-]{36}$/.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  if (!k || k.purpose !== "gold" || !k.passCode) notFound();
  const tapLink = abs(`/live?card=${k.passCode}`);
  // GRANTED Black Card — Student Edition (2026-12-05, owner): matte black with pearl/silver accents. Platinum was removed.
  const black = "linear-gradient(150deg,#141414 0%,#0A0A0A 45%,#1C1C1C 70%,#090909 100%)";
  const pearl = "#E9E6DF";
  const label = (k.passLabel ?? "Black Card").replace(/^gold\b/i, "Black");
  return (
    <div className="printroot" style={{ background: "#fff", color: "#0A0A0A", minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column", gap: 18, alignItems: "center" }}>
      <style>{`@page { margin: 0.4in } @media print { .noprint { display: none !important } .printroot { padding: 0 !important } }
        .gface { width: 3.5in; height: 2in; border-radius: 0.14in; overflow: hidden; box-shadow: 0 0 0 1px #ddd; display: flex; align-items: center; justify-content: center; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact }`}</style>
      <p className="noprint small" style={{ margin: 0, maxWidth: 520, textAlign: "center" }}>Front and back of {label}. Send this to your printer as the guide for a matte black card with pearl/silver accents. No QR — this card is tap only.</p>
      <div className="noprint card" style={{ maxWidth: 520, gap: 4, padding: 12, border: "1px solid #ddd", borderRadius: 12 }}>
        <b className="small">Write this on the card&apos;s NFC chip</b>
        <code style={{ overflowWrap: "anywhere", fontSize: 13 }}>{tapLink}</code>
        <span className="xs" style={{ color: "#555" }}>Use any NFC writer app (for example NFC Tools): Write → Add a record → URL → paste this link → tap the card. Metal cards need an on-metal NFC tag.</span>
      </div>
      <div className="gface" style={{ background: black, color: pearl, flexDirection: "column", gap: 4, padding: "0.14in" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nearest-wordmark-dark.png" alt="Nearest" style={{ width: "1.3in", height: "0.4in", objectFit: "contain", filter: "brightness(0) invert(0.92)" }} />
        <span style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontWeight: 600, letterSpacing: "0.16em", fontSize: 20 }}>GRANTED</span>
        <span style={{ letterSpacing: "0.32em", fontSize: 7, color: "#B9B6AE" }}>STUDENT EDITION</span>
        <span style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontSize: 9.5, marginTop: 3, color: "#CFCBC2" }}>A free service for you — then pass it on.</span>
      </div>
      <div className="gface" style={{ background: "#0A0A0A", color: pearl, flexDirection: "row", gap: "0.14in", padding: "0.14in" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", gap: 3, flex: 1 }}>
          <span style={{ fontWeight: 800, fontSize: 10, letterSpacing: "0.12em" }}>TAP. VOTE. CLAIM.</span>
          <span style={{ fontWeight: 800, fontSize: 9, letterSpacing: "0.12em" }}>PASS IT ON.</span>
          <span style={{ fontSize: 6.5, lineHeight: 1.3, color: "#CFCBC2" }}>Tap your phone to this card, vote, then create your free Nearest account to receive a free-service voucher. Then give this card to another student.</span>
          <span style={{ fontSize: 6, letterSpacing: "0.06em", color: "#A9A59C" }}>High School | College | Trade School</span>
          <span style={{ fontSize: 7, fontWeight: 700 }}>usenearest.com/live</span>
          <span style={{ fontSize: 5.5, color: "#8E8A82" }}>{label} · {(k.sharedNumber ?? "").replace(/(\d{4})(?=\d)/g, "$1 ")} · {k.sharedCode}</span>
        </div>
        <div aria-label="Tap here" style={{ width: "1.05in", height: "1.05in", borderRadius: "50%", border: `1.5px solid ${pearl}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={pearl} strokeWidth="1.6" strokeLinecap="round"><path d="M6 8.5a5 5 0 0 1 0 7" /><path d="M9.5 6a9 9 0 0 1 0 12" /><path d="M13 3.5a13 13 0 0 1 0 17" /></svg>
          <span style={{ fontSize: 7, fontWeight: 800, letterSpacing: "0.2em" }}>TAP</span>
        </div>
      </div>
      <p className="noprint xs" style={{ margin: 0 }}>To print: Ctrl+P (Cmd+P on a Mac) with “Background graphics” on.</p>
    </div>
  );
}
