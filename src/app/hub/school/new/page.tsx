import { redirect } from "next/navigation";
import Link from "next/link";
import { currentHubEmployee } from "@/lib/hub/auth";
import { NewSchoolForm } from "@/components/hub/HubForms";
import { HubHeader } from "../../HubHeader";

export const dynamic = "force-dynamic";

export default async function NewSchool() {
  const e = await currentHubEmployee();
  if (!e) redirect("/hub");
  return (
    <>
      <HubHeader name={`${e.firstName} ${e.lastName}`.trim()} no={e.employeeNo} />
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 760 }}>
        <Link href="/hub" className="sm">← All schools</Link>
        <NewSchoolForm />
      </div>
    </>
  );
}
