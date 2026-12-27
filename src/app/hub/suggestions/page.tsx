import { redirect } from "next/navigation";
import { currentHubEmployee } from "@/lib/hub/auth";
import { SuggestionBox } from "@/components/hub/HubViews";
import { HubHeader } from "../HubHeader";

export const dynamic = "force-dynamic";

export default async function Suggestions() {
  const e = await currentHubEmployee();
  if (!e) redirect("/hub");
  return (
    <>
      <HubHeader name={`${e.firstName} ${e.lastName}`.trim()} no={e.employeeNo} />
      <div className="wrap" style={{ maxWidth: 760 }}><SuggestionBox /></div>
    </>
  );
}
