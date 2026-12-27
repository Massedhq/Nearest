import { NextResponse } from "next/server";
import { holdByInviteCode, classPath, INVITE_COOKIE } from "@/lib/class-series";
import { abs } from "@/lib/public/site";

export const dynamic = "force-dynamic";

/**
 * A non-student model's own invite link (2026-12-27): /ci/<code>?to=student|pro. Remembers who invited them
 * (cookie, 14 days) and opens the model call (students) or the class (hairstylists). When that person signs up for
 * the same date, the inviter's standby seat is confirmed.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const to = new URL(req.url).searchParams.get("to") === "pro" ? "pro" : "student";
  const found = await holdByInviteCode(code);
  if (!found) return NextResponse.redirect(abs("/browse?who=student"));
  const res = NextResponse.redirect(abs(classPath(found.s, to)));
  res.cookies.set(INVITE_COOKIE, code, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 14 });
  return res;
}
