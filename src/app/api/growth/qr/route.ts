import QRCode from "qrcode";
import { getViewer } from "@/lib/viewer";
import { partnerForUser, linksFor } from "@/lib/growth/core";

const NAMES = { p: "professional", c: "customer", i: "invite-a-partner" } as const;

/** The signed-in partner's QR code for one of their links, as a PNG download. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind") as keyof typeof NAMES;
  if (!(kind in NAMES)) return new Response("Not found", { status: 404 });
  const viewer = await getViewer();
  const p = await partnerForUser(viewer?.user?.id);
  if (!p?.code || !["active", "approved"].includes(p.status)) return new Response("Not found", { status: 404 });
  const link = (await linksFor(p.code))[kind];
  const png = await QRCode.toBuffer(link, { type: "png", width: 1024, margin: 2, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "content-disposition": `attachment; filename="nearest-${NAMES[kind]}-qr.png"`, "cache-control": "private, no-store" } });
}
