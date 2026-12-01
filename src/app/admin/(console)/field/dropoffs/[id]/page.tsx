import { PlacementDetail } from "@/components/field/PlacementViews";
import { ownerField, FieldHead } from "../../shell";

export const metadata = { title: "Placement · Field team" };
export const dynamic = "force-dynamic";

export default async function FieldPlacement({ params }: { params: Promise<{ id: string }> }) {
  const a = await ownerField();
  return (<><FieldHead at="/dropoffs" title="Placement" simple={!a.main} /><PlacementDetail actor={a} base="/admin/field" id={(await params).id} /></>);
}
