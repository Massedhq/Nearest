import { DropoffsView } from "@/components/field/SpotViews";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../team";

export const metadata = { title: "Community placements", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Dropoffs() {
  const f = await assistantField(); const { a, name, owner } = f;
  return <OutreachShell viewAs={f.viewAs} at="/dropoffs" title="Community placements" name={name} owner={owner}><DropoffsView actor={a} base="/outreach" /></OutreachShell>;
}
