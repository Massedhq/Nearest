import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { NewSchoolForm } from "@/components/hub/HubForms";

export const metadata = { title: "Add a school" };
export const dynamic = "force-dynamic";

export default async function NewSchoolAdmin() {
  await requireAdmin();
  return (
    <>
      <AdminHead eyebrow="Counselors Outreach Corner" title="Add a school" />
      <div className="co" style={{ minHeight: 0, borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 14, maxWidth: 780 }}>
        <Link href="/admin/hub" className="sm">← All schools</Link>
        <NewSchoolForm />
      </div>
    </>
  );
}
