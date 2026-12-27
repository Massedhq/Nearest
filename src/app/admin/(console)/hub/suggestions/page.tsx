import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { SuggestionBox } from "@/components/hub/HubViews";

export const metadata = { title: "Suggestion box" };
export const dynamic = "force-dynamic";

export default async function SuggestionsAdmin() {
  await requireAdmin();
  return (
    <>
      <AdminHead eyebrow="Counselors Outreach Corner" title="Suggestion box" />
      <div className="co" style={{ minHeight: 0, borderRadius: 16, padding: 12, maxWidth: 780 }}><SuggestionBox manage /></div>
    </>
  );
}
