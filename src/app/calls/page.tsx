import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, modelCalls, professionalProfiles, partnerPages, users, cities } from "@/db";
import { getViewer } from "@/lib/viewer";
import { liveProWhere } from "@/lib/search";
import { PARTNER_SIDE_SQL } from "@/lib/model-calls";
import { partnerName } from "@/lib/partner-booking";
import { partnerPagePath } from "@/lib/partners";
import { ModelCallCard } from "@/components/ModelCallCard";
import { ClassSeriesCard } from "@/components/class-series/ClassSeriesCard";
import { TopBar } from "@/components/TopBar";
import { Tabs } from "@/components/Tabs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Model Calls" };

/**
 * Model Calls for people who aren't students (2026-12-23, owner): "I'm not a student" on the front page → 18+ account →
 * here. Anyone can LOOK without an account (2026-12-23, owner); booking a spot asks them to create an account first
 * (the partner Model Call confirm page → requirePartnerBooker → sign-up). Only professionals with a PUBLIC profile (a live Nearest Partner page) and only the Model Calls they already show
 * on their public side, at the public price. Booking goes through that professional's partner page. Student prices,
 * student-only Model Calls and regular student services never show here.
 */
export default async function PublicModelCalls() {
  const viewer = await getViewer();
  if (viewer?.user?.accountType === "student") redirect("/model-calls"); // students keep their own Model Calls
  const customer = viewer?.user?.accountType === "customer";
  const rows = await db.select({ call: modelCalls, page: partnerPages, p: professionalProfiles, u: users, city: cities.name })
    .from(modelCalls)
    .innerJoin(professionalProfiles, eq(professionalProfiles.userId, modelCalls.userId))
    .innerJoin(partnerPages, eq(partnerPages.userId, modelCalls.userId))
    .innerJoin(users, eq(users.id, modelCalls.userId))
    .leftJoin(cities, eq(cities.id, professionalProfiles.cityId))
    .where(and(...liveProWhere(null, "all", { partnerPage: true }), eq(partnerPages.published, true), isNull(partnerPages.pausedAt), sql`${professionalProfiles.slug} is not null`,
      PARTNER_SIDE_SQL, eq(modelCalls.status, "open"), gt(modelCalls.startsAt, new Date()), sql`${modelCalls.spotsTaken} < ${modelCalls.spots}`))
    .orderBy(asc(modelCalls.startsAt))
    .limit(60);
  return (
    <div className="scr">
      <TopBar title="Model Calls" back={customer ? undefined : "/"} />
      <div className="body">
        <h1 className="disp h1">Model Calls</h1>
        <p className="muted small p">Professionals building their portfolio, often at a lower price. Book a spot and help a professional grow.</p>
        {!viewer && (
          <div className="card" style={{ gap: 8 }}>
            <b>Look around — create a free account when you&apos;re ready to book.</b>
            <span className="small muted">Anyone 18 or older. No school or ID needed.</span>
            <Link className="btn sm" href="/join">Create my account</Link>
            <span className="small muted" style={{ textAlign: "center" }}>Already have an account? <Link className="link" href="/sign-in?redirect_url=/calls">Sign in</Link></span>
          </div>
        )}
        {rows.length === 0 && <p className="small muted p">No open Model Calls right now. Check back soon.</p>}
        {rows.map((r) => {
          const base = partnerPagePath(r.p.slug!);
          return <ModelCallCard key={r.call.id} side="partner" c={{ call: r.call, businessName: partnerName(r), city: r.city }} href={`${base}/model-calls/${r.call.id}`} proHref={base} />;
        })}
        {/* Free class model calls open to non-students (eligibility "Non-students only" / "Open to everyone"). */}
        <ClassSeriesCard audience="student" seer="nonstudent" userId={viewer?.user?.id ?? null} buttonLabel="See the model call & register" />
      </div>
      {customer && <Tabs kind="customer" active="Model Calls" />}
    </div>
  );
}
