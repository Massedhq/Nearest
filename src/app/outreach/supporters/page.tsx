import { SupportersView } from "@/components/field/SupporterViews";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../team";

export const metadata = { title: "Community supporters", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Supporters({ searchParams }: { searchParams: Promise<{ add?: string; added?: string }> }) {
  const f = await assistantField(); const { a, name, owner } = f;
  const { add, added } = await searchParams;
  return <OutreachShell viewAs={f.viewAs} at="/supporters" title="Community supporters" name={name} owner={owner}><SupportersView actor={a} base="/outreach" add={add} added={added} /></OutreachShell>;
}
