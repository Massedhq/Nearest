import { and, eq } from "drizzle-orm";
import { db, growthSignatures, growthDocs, growthPartners } from "@/db";
import { getViewer } from "@/lib/viewer";
import { agreementPdf } from "@/lib/growth/pdf";
import { partnerNo } from "@/lib/growth/rules";

/** A signed agreement as a PDF — for the partner who signed it, or the main owner. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const viewer = await getViewer();
  if (!viewer?.user) return new Response("Not found", { status: 404 });
  const [row] = await db.select({ s: growthSignatures, d: growthDocs, p: growthPartners }).from(growthSignatures)
    .innerJoin(growthDocs, eq(growthDocs.id, growthSignatures.docId)).innerJoin(growthPartners, eq(growthPartners.id, growthSignatures.partnerId))
    .where(and(eq(growthSignatures.id, id)));
  if (!row) return new Response("Not found", { status: 404 });
  const { isMainOwner } = await import("@/lib/admin");
  if (row.p.userId !== viewer.user.id && !(viewer.admin && (await isMainOwner(viewer.user.id)))) return new Response("Not found", { status: 404 });
  const bytes = await agreementPdf({ title: row.d.title, version: row.d.version, body: row.d.body, printedName: row.s.printedName, signature: row.s.signature, signedAt: row.s.signedAt, ip: row.s.ip, userAgent: row.s.userAgent, bodyHash: row.s.bodyHash, consent: row.s.consent, partnerNo: partnerNo(row.p.number), email: row.p.email });
  const name = `${row.d.title.replace(/[^A-Za-z0-9]+/g, "-")}-v${row.d.version}-signed.pdf`;
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" } });
}
