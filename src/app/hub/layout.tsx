import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Nearest Hub · Counselors Outreach Corner",
  robots: { index: false, follow: false },
  manifest: "/hub/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Nearest Hub", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#10271D" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="co">{children}</div>;
}
