import { redirect } from "next/navigation";
import { currentHubEmployee } from "@/lib/hub/auth";
import { SchoolView } from "@/components/hub/HubViews";
import { HubHeader } from "../../HubHeader";

export const dynamic = "force-dynamic";

export default async function School({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const e = await currentHubEmployee();
  if (!e) redirect("/hub");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return (
    <>
      <HubHeader name={`${e.firstName} ${e.lastName}`.trim()} no={e.employeeNo} />
      <div className="wrap" style={{ maxWidth: 860 }}><SchoolView base="/hub" id={id} saved={sp.saved} /></div>
    </>
  );
}
