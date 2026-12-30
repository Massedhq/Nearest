import { NextResponse } from "next/server";
import { INV_COOKIE } from "@/lib/growth/attribution";

/** An owner's Growth Partner invitation link: remember the invitation on this device (7 days), then the welcome page. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = NextResponse.redirect(new URL("/growth", req.url));
  if (/^[0-9a-f]{48}$/.test(token)) res.cookies.set(INV_COOKIE, token, { maxAge: 60 * 60 * 24 * 7, path: "/", sameSite: "lax", secure: true, httpOnly: true });
  return res;
}
