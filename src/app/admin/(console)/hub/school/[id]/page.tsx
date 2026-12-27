import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { SchoolView } from "@/components/hub/HubViews";

export const metadata = { title: "School" };
export const dynamic = "force-dynamic";

export default async function SchoolAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return (
    <>
      <AdminHead eyebrow="Counselors Outreach Corner" title="School" />
      <div className="co" style={{ minHeight: 0, borderRadius: 16, padding: 12, maxWidth: 880 }}><SchoolView base="/admin/hub" id={id} saved={sp.saved} /></div>
    </>
  );
}
