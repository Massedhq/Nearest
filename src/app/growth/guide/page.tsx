import Link from "next/link";
import { requirePartner } from "@/lib/growth/session";
import { guideFor } from "@/lib/guide";
import { GuideView } from "@/components/GuideView";

export const dynamic = "force-dynamic";

/** Growth Partners' own "How it works" (signed-in partners only). */
export default async function GrowthGuide() {
  await requirePartner();
  const sections = await guideFor("growth");
  return (
    <div className="scr ws gp">
      <div className="body" style={{ gap: 14 }}>
        <Link className="link small" href="/growth/dashboard">← Back to my dashboard</Link>
        <h1 className="disp h1" style={{ margin: 0 }}>How it works</h1>
        <GuideView sections={sections} intro="Everything about being a Nearest Growth Partner — your links, earnings, payouts and levels. Tap a question to open it." />
      </div>
    </div>
  );
}
