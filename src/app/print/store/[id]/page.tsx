import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, passPickups } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { abs } from "@/lib/public/site";

export const metadata = { title: "Store poster — print", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Printable store poster (2026-12-04): 8.5 × 11 in, black and gold, the store's own QR (usenearest.com/live?store=<code>).
 * Scanning it at the store starts the claim for the card waiting there. Main owner only.
 */
export default async function StorePoster({ params }: { params: Promise<{ id: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const p = /^[0-9a-f-]{36}$/.test(id) ? await db.query.passPickups.findFirst({ where: eq(passPickups.id, id) }) : null;
  if (!p?.qrCode) notFound();
  const qr = await QRCode.toDataURL(abs(`/live?store=${p.qrCode}`), { margin: 1, width: 900, color: { dark: "#0A0A0A", light: "#FFFFFF" } });
  return (
    <div className="printroot" style={{ background: "#fff", minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
      <style>{`@page { size: letter; margin: 0 } @media print { .noprint { display: none !important } .printroot { padding: 0 !important } }
        .poster { width: 8.5in; height: 11in; background: #0A0A0A; color: #F3E3B0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.3in; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 0.6in }`}</style>
      <p className="noprint small" style={{ margin: 0 }}>Poster for {p.name}. Print on letter paper with &ldquo;Background graphics&rdquo; on (Ctrl+P / Cmd+P).</p>
      <div className="poster">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nearest-wordmark.png" alt="Nearest" style={{ width: "3in", height: "0.9in", objectFit: "contain" }} />
        <div style={{ fontWeight: 800, letterSpacing: "0.25em", fontSize: 40, lineHeight: 1.1 }}>GRANTED GOLD<br />IS HERE</div>
        <div style={{ fontFamily: "var(--font-display, 'Bodoni Moda', serif)", fontSize: 26, color: "#fff" }}>Students: scan to claim the card waiting at {p.name}.</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Scan to claim" style={{ width: "3.6in", height: "3.6in", borderRadius: 18, background: "#fff", padding: 10 }} />
        <div style={{ fontWeight: 800, letterSpacing: "0.18em", fontSize: 22 }}>SCAN · VOTE · SIGN UP · CLAIM</div>
        <div style={{ fontSize: 15, color: "#E8DDBE", maxWidth: "6in" }}>An employee releases the card once your account is set up. Follow every card at usenearest.com/live</div>
      </div>
    </div>
  );
}
