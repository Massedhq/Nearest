import { PlacementDetail } from "@/components/field/PlacementViews";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../../team";

export const metadata = { title: "Placement", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Placement({ params }: { params: Promise<{ id: string }> }) {
  const f = await assistantField(); const { a, name, owner } = f;
  return <OutreachShell viewAs={f.viewAs} at="/dropoffs" title="Placement" name={name} owner={owner}><PlacementDetail actor={a} base="/outreach" id={(await params).id} /></OutreachShell>;
}
