import { NextResponse } from "next/server";
import { growthClick } from "@/lib/growth/attribution";

/** A Growth Partner's link: /grow/p/CODE (professionals), /grow/c/CODE (customers), /grow/i/CODE (invite a partner). */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string; code: string }> }) {
  const { kind, code } = await params;
  if (kind !== "p" && kind !== "c" && kind !== "i") return NextResponse.redirect(new URL("/", req.url));
  return growthClick(req, code, kind);
}
