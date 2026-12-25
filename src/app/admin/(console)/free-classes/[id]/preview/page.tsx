import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHead } from "@/components/AdminHead";
import { ClassPage } from "@/components/class-series/ClassPage";
import { ClassSeriesCard } from "@/components/class-series/ClassSeriesCard";
import { requireMainOwner } from "@/lib/admin";
import { seriesById, publishProblems } from "@/lib/class-series";
import { publishClass } from "@/app/admin/series-actions";

export const metadata = { title: "Class preview" };
export const dynamic = "force-dynamic";

/** Main owner: see the class exactly as a student or a professional will — the card under Model Calls and the class page. */
export default async function ClassPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ as?: string; err?: string }> }) {
  await requireMainOwner({ page: true });
  const { id } = await params;
  const q = await searchParams;
  const s = await seriesById(id);
  if (!s) notFound();
  const as = q.as === "pro" ? "pro" : "student";
  const problems = await publishProblems(s);
  return (
    <>
      <AdminHead eyebrow={`Preview · ${s.title}`} title={as === "pro" ? "What professionals see" : "What students see"} />
      {q.err && <div className="card bad small"><span>{q.err}</span></div>}
      <div className="card" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className={`chip${as === "student" ? " on" : ""}`} href={`/admin/free-classes/${s.id}/preview?as=student`}>As a student</Link>
          <Link className={`chip${as === "pro" ? " on" : ""}`} href={`/admin/free-classes/${s.id}/preview?as=pro`}>As a professional</Link>
          <Link className="link small" href={`/admin/free-classes/${s.id}`}>Back to editing</Link>
        </div>
        {s.status === "published"
          ? <span className="tag ok" style={{ alignSelf: "flex-start" }}>Live</span>
          : <form action={publishClass}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={`/admin/free-classes/${s.id}/preview?as=${as}`} /><button className="btn" disabled={problems.length > 0}>Publish live</button></form>}
        {s.status !== "published" && problems.length > 0 && <span className="xs muted">Before you can publish: add {problems.join(", ")}.</span>}
      </div>
      <div className="acols">
        <div className="col" style={{ gap: 8 }}>
          <span className="eyebrow">Under Model Calls</span>
          <div style={{ maxWidth: 420, width: "100%" }}><ClassSeriesCard audience={as} seriesId={s.id} buttonLabel={as === "pro" ? "Register — free" : "See the class"} /></div>
        </div>
        <div className="col" style={{ gap: 8 }}>
          <span className="eyebrow">The class page (its own link)</span>
          <div style={{ maxWidth: 420, width: "100%", border: "1px solid rgba(255,255,255,.12)", borderRadius: 18, overflow: "hidden" }}>
            <ClassPage series={s} q={{}} preview={as} door={as} />
          </div>
        </div>
      </div>
    </>
  );
}
