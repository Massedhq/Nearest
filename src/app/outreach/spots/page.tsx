import { SpotsView } from "@/components/field/SpotViews";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../team";

export const metadata = { title: "Spots & events", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Spots() {
  const f = await assistantField(); const { a, name, owner } = f;
  return <OutreachShell viewAs={f.viewAs} at="/spots" title="Spots & events" name={name} owner={owner}><SpotsView actor={a} /></OutreachShell>;
}
