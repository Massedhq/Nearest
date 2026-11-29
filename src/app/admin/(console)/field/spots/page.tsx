import { SpotsView } from "@/components/field/SpotViews";
import { ownerField, FieldHead } from "../shell";

export const metadata = { title: "Spots & events · Field team" };
export const dynamic = "force-dynamic";

export default async function FieldSpots() {
  const a = await ownerField();
  return (<><FieldHead at="/spots" title="Spots & events" simple={!a.main} /><SpotsView actor={a} /></>);
}
