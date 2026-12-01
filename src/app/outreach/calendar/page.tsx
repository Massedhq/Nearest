import { CalendarView } from "@/components/field/CalendarView";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../team";

export const metadata = { title: "Calendar", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const f = await assistantField(); const { a, name, owner } = f;
  return <OutreachShell viewAs={f.viewAs} at="/calendar" title={`${owner}'s calendar`} name={name} owner={owner}><CalendarView actor={a} base="/outreach" /></OutreachShell>;
}
