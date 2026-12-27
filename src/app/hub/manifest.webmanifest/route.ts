import { NextResponse } from "next/server";

/** "Nearest Hub" on the phone's home screen — opens straight to the Counselors Outreach Corner. */
export function GET() {
  const body = {
    id: "/hub", name: "Nearest Hub", short_name: "Nearest Hub", description: "Counselors Outreach Corner — Nearest staff workspace.",
    start_url: "/hub", scope: "/hub", display: "standalone", background_color: "#FBFAF6", theme_color: "#10271D",
    icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
  return new NextResponse(JSON.stringify(body), { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=300" } });
}
