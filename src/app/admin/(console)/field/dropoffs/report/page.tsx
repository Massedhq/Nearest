import { PlacementsReport } from "@/components/field/PlacementViews";
import { ownerField, FieldHead } from "../../shell";

export const metadata = { title: "Community placements — results · Field team" };
export const dynamic = "force-dynamic";

export default async function FieldPlacementReport({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const a = await ownerField();
  const sp = await searchParams;
  return (<><FieldHead at="/dropoffs" title="Community placements — results" simple={!a.main} /><PlacementsReport actor={a} base="/admin/field" from={sp.from} to={sp.to} /></>);
}
