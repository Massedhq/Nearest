import { requireAdmin } from "@/lib/admin";
import { WALKTHROUGH_HTML } from "@/content/granted-walkthrough";

/** The GRANTED cards walkthrough page — admins only (owners and staff). Shown inside Admin → Links → GRANTED cards walkthrough. */
export async function GET() {
  await requireAdmin();
  return new Response(WALKTHROUGH_HTML, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Frame-Options": "SAMEORIGIN" },
  });
}
