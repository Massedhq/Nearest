import { CalendarView } from "@/components/field/CalendarView";
import { ownerField, FieldHead } from "../shell";

export const metadata = { title: "My calendar · Field team" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const a = await ownerField();
  return (<><FieldHead at="/calendar" title="My calendar" /><CalendarView actor={a} base="/admin/field" /></>);
}
