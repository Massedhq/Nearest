import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Pages anyone can open. Everything else needs a signed-in user; role checks
// happen again in each layout, page and server action (never only here).
const PUBLIC_EXACT = new Set(["/", "/pro", "/manifest.webmanifest", "/pro/manifest.webmanifest", "/sw.js", "/api/stripe/webhook", "/api/cron/sweep", "/terms", "/privacy", "/api/rep/accept", "/api/leads/accept", "/api/assistant/accept", "/api/team/accept", "/card", "/robots.txt", "/sitemap.xml", "/llms.txt", "/indexnow-key.txt"]); // rep accept checks sign-in itself and sends signed-out people to sign in
const PUBLIC_PREFIX = ["/sign-in", "/sign-up", "/pro/sign-in", "/pro/sign-up", "/pro/invite/", "/pro/claim/", "/admin/sign-in", "/admin/sign-up", "/rep/join/", "/rep/agreement", "/guardian/", "/go/", "/unsubscribe/", "/invite-expired", "/api/inbound/", "/api/time", "/r/", "/supporters", "/api/supporters/", "/leads/join/", "/leads/i/", "/pro/assistant/join/", "/outreach/join/", "/pop-ups", "/ocr/", "/meet", "/api/meet/", "/vote", "/live", "/api/live", "/t/", "/partners", "/link/", "/api/shop/", "/reps/demo", "/agreement/", "/api/educator-upload", "/mc/", "/d/", "/f/", "/g/", "/gc/", "/pk/", "/o/", "/paid", "/join", "/calls", "/browse", "/campaign-outreach", "/hub", "/fluffy-ponytail", "/class/", "/model-call/", "/ci/", "/classroom", "/demo/", "/growth", "/grow/", "/api/growth/", "/consent/", "/api/home-event",
  // Public resource center (SEO): anonymous, indexable pages — see src/app/(public) and src/lib/public/site.ts
  "/about-nearest", "/for-professionals", "/grow-your-beauty-business", "/free-business-listing", "/get-more-clients", "/beauty-marketing-resources", "/student-beauty-services", "/resources", "/locations", "/contact", "/faq"]; // supporter pages: public; each checks its own token. /ocr/: the self-hosted screenshot reader (OCR engine + English language file)

function isPublic(path: string) {
  if (/^\/pro-[a-z0-9-]{2,40}$/i.test(path)) return true; // shareable pro links: usenearest.com/pro-<name>
  if (/^\/par-[a-z0-9-]{2,40}$/i.test(path)) return true; // shareable partner links: usenearest.com/par-<name> → their partner page
  return PUBLIC_EXACT.has(path) || PUBLIC_PREFIX.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`));
}

/** Partner links (?ref=AVY): remember the code for 30 days so the partner gets credit even if they sign up later. */
function withRef(req: Request & { nextUrl: URL }, res: NextResponse) {
  const ref = req.nextUrl.searchParams.get("ref");
  if (ref && /^[A-Za-z0-9]{3,12}$/.test(ref)) res.cookies.set("nearest_ref", ref.toUpperCase(), { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax", secure: true, httpOnly: true });
  // Sales rep links (?rep=RXXXXXX): same 30-day memory, kept separate from partner links.
  const rep = req.nextUrl.searchParams.get("rep");
  if (rep && /^[A-Za-z0-9]{3,12}$/.test(rep)) res.cookies.set("nearest_rep", rep.toUpperCase(), { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax", secure: true, httpOnly: true });
  // Student "Invite friends" links (?friend=FXXXXXX): both students get $5 once the friend is verified.
  const friend = req.nextUrl.searchParams.get("friend");
  if (friend && /^[A-Za-z0-9]{3,12}$/.test(friend)) res.cookies.set("nearest_friend", friend.toUpperCase(), { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax", secure: true, httpOnly: true });
  return res;
}

export default clerkMiddleware(async (auth, req) => {
  const path = req.nextUrl.pathname;
  if (isPublic(path)) return withRef(req, NextResponse.next());
  const { userId } = await auth();
  if (userId) {
    // Admin pages check the path against the owner's menu (requireAdmin → owner-menu), so pass it along.
    if (path.startsWith("/admin")) {
      const headers = new Headers(req.headers);
      headers.set("x-nearest-path", path);
      return withRef(req, NextResponse.next({ request: { headers } }));
    }
    if (req.headers.has("x-nearest-path")) { const headers = new Headers(req.headers); headers.delete("x-nearest-path"); return withRef(req, NextResponse.next({ request: { headers } })); }
    return withRef(req, NextResponse.next());
  }
  if (path.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const signIn = path.startsWith("/admin") ? "/admin/sign-in" : path.startsWith("/pro") ? "/pro/sign-in" : "/sign-in";
  const url = new URL(signIn, req.url);
  url.searchParams.set("redirect_url", req.nextUrl.pathname + req.nextUrl.search);
  return withRef(req, NextResponse.redirect(url));
});

export const config = {
  matcher: [
    "/((?!_next|icons|brand|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|mp4|webm|vtt)).*)",
    "/(api|trpc)(.*)",
  ],
};
