export const metadata = { title: "Campaign Outreach · Nearest", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="co">{children}</div>;
}
