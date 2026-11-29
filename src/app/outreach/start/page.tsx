import { StartHere } from "@/components/field/SpotViews";
import { OutreachShell } from "@/components/field/OutreachShell";
import { assistantField } from "../team";

export const metadata = { title: "Start here", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Read first (2026-11-29, owner): how Nearest works, one section at a time — the rest of the workspace opens after. */
export default async function Start({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const f = await assistantField({ orientation: false }); const { a, name, owner } = f;
  const { done } = await searchParams;
  return <OutreachShell viewAs={f.viewAs} at="/start" title="Start here — how Nearest works" name={name} owner={owner}><StartHere actor={a} userId={f.assistantUserId} preview={f.viewAs} done={!!done} /></OutreachShell>;
}
