import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";

export const metadata = { title: "GRANTED cards walkthrough" };
export const dynamic = "force-dynamic";

/**
 * GRANTED cards, start to finish (2026-12-20, owner): the Golden Card and Black Card journeys step by step with sample
 * students — every phone screen in the app's real wording, with Nearest LIVE beside each step. Admins only.
 */
export default async function Walkthrough() {
  await requireAdmin();
  return (
    <>
      <AdminHead eyebrow="Links" title="GRANTED cards walkthrough" right={<Link className="btn ghost sm" style={{ width: "auto" }} href="/api/admin/walkthrough" target="_blank">Open full screen</Link>} />
      <p className="xs muted p">Sample students (Maya, Jordan, Ava) and a sample store. The screens and wording are the real ones. Use Back / Next at the bottom or the arrow keys. Only people with an admin login can open it.</p>
      <iframe src="/api/admin/walkthrough" title="GRANTED cards walkthrough" style={{ width: "100%", height: "calc(100vh - 210px)", minHeight: 640, border: "1px solid #242427", borderRadius: 18, background: "#0B0B0C" }} />
      <Link className="link small" href="/admin/links">← All links</Link>
    </>
  );
}
