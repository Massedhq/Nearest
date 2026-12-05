import { NextResponse } from "next/server";
import { reportLost } from "@/lib/lost-cards";
import { getViewer } from "@/lib/viewer";

/** POST { cardId, what, note?, contact? } — "Report this card" on Nearest LIVE (anyone; 5 per hour per network). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = await getViewer().catch(() => null);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const r = await reportLost({ cardId: String(b.cardId ?? ""), what: String(b.what ?? "lost"), note: String(b.note ?? ""), contact: String(b.contact ?? ""), userId: v?.user?.id ?? null, ip });
  return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
}
