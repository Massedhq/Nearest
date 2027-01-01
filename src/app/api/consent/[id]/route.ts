import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, bookings, users } from "@/db";
import { canReadConsent, proShownName } from "@/lib/consent";
import { consentPdf } from "@/lib/growth/pdf";
import { logActivity } from "@/lib/log";

/** Signed consent form as a PDF — the booking's professional or a Nearest admin only (logged). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const ok = await canReadConsent(id);
  if (!ok || ok.r.status !== "signed" || !ok.r.signedAt) return new NextResponse("Not found", { status: 404 });
  const { r } = ok;
  const [b, u, pro] = await Promise.all([
    db.query.bookings.findFirst({ where: eq(bookings.id, r.bookingId) }),
    db.query.users.findFirst({ where: eq(users.id, r.clientId) }),
    proShownName(r.proId),
  ]);
  const whenTxt = b ? b.startsAt.toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "long", timeStyle: "short" }) : "";
  const bytes = await consentPdf({
    title: r.title, version: r.version, client: [u?.firstName, u?.lastName].filter(Boolean).join(" ") || "Client", pro, service: b?.serviceName ?? "", when: whenTxt,
    answers: r.answers, agreed: r.agreed, signer: r.signer, signerName: r.signerName ?? "", relationship: r.signerRelationship, signature: r.signature, signedAt: r.signedAt!, ip: r.ip, userAgent: r.userAgent,
  });
  await logActivity({ actorUserId: ok.by, action: "consent.pdf_downloaded", targetType: "consent_response", targetId: r.id }).catch(() => null);
  return new NextResponse(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="consent-form-${r.id.slice(0, 8)}.pdf"`, "cache-control": "no-store" } });
}
