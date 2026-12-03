import { SupportersView } from "@/components/field/SupporterViews";
import { ownerField, FieldHead } from "../shell";

export const metadata = { title: "Community supporters · Field team" };
export const dynamic = "force-dynamic";

export default async function FieldSupporters({ searchParams }: { searchParams: Promise<{ add?: string; added?: string }> }) {
  const a = await ownerField();
  const { add, added } = await searchParams;
  return (<><FieldHead at="/supporters" title="Community supporters" simple={!a.main} /><SupportersView actor={a} base="/admin/field" add={add} added={added} /></>);
}
