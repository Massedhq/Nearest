import { NextResponse } from "next/server";
import { abs } from "@/lib/public/site";

/** Old link → the class's hold step at its new address. */
export function GET() {
  return NextResponse.redirect(abs("/class/fluffy-ponytail/hold"));
}
