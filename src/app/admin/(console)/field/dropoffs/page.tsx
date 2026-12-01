import { DropoffsView } from "@/components/field/SpotViews";
import { ownerField, FieldHead } from "../shell";

export const metadata = { title: "Community placements · Field team" };
export const dynamic = "force-dynamic";

export default async function FieldDropoffs() {
  const a = await ownerField();
  return (<><FieldHead at="/dropoffs" title="Community placements" simple={!a.main} /><DropoffsView actor={a} base="/admin/field" /></>);
}
