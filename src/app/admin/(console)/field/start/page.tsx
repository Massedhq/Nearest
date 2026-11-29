import { StartHere } from "@/components/field/SpotViews";
import { ownerField, FieldHead } from "../shell";

export const metadata = { title: "Start here · Field team" };
export const dynamic = "force-dynamic";

/** What assistants read before their workspace opens (owners read it here; progress is on My assistants). */
export default async function FieldStart() {
  const a = await ownerField();
  return (<><FieldHead at="/start" title="Start here — what your assistants read" simple={!a.main} /><StartHere actor={a} userId={null} preview /></>);
}
