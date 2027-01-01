import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { DOORS, HOME_COOKIE, recordHomeEvent, type Door } from "@/lib/home-stats";
import { homeDesign } from "@/lib/home-supporters";

/** Home page beacon (public): { kind: "visit" | "pick", door? }. Never fails loudly; bots are ignored. */
export async function POST(req: Request) {
  try {
    const ua = req.headers.get("user-agent") ?? "";
    if (!ua || /bot|crawl|spider|preview|headless/i.test(ua)) return new NextResponse(null, { status: 204 });
    const body = await req.json().catch(() => ({})) as { kind?: string; door?: string };
    const kind = body.kind === "pick" ? "pick" : body.kind === "visit" ? "visit" : null;
    if (!kind) return new NextResponse(null, { status: 204 });
    const door = DOORS.includes(body.door as Door) ? (body.door as Door) : null;
    if (kind === "pick" && !door) return new NextResponse(null, { status: 204 });
    const jar = await cookies();
    let sid = jar.get(HOME_COOKIE)?.value ?? "";
    if (!/^[0-9a-f]{32}$/.test(sid)) sid = randomBytes(16).toString("hex");
    await recordHomeEvent(sid, kind, door, await homeDesign());
    const res = new NextResponse(null, { status: 204 });
    res.cookies.set(HOME_COOKIE, sid, { maxAge: 60 * 60 * 24 * 90, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
    return res;
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
