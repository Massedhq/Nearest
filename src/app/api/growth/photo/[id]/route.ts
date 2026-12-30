import { eq } from "drizzle-orm";
import { db, growthPartners } from "@/db";
import { getViewer } from "@/lib/viewer";
import { readEvidence } from "@/lib/campaign-storage";

/** A partner's private photo: only the partner and the main owner can open it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const viewer = await getViewer();
  const p = await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, id) });
  if (!viewer?.user || !p?.photoUrl) return new Response("Not found", { status: 404 });
  const { isMainOwner } = await import("@/lib/admin");
  if (p.userId !== viewer.user.id && !(viewer.admin && (await isMainOwner(viewer.user.id)))) return new Response("Not found", { status: 404 });
  const f = await readEvidence(p.photoUrl, p.photoAccess ?? "public");
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(f.body, { headers: { "content-type": f.type, "cache-control": "private, no-store" } });
}
