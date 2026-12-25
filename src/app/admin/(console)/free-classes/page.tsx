import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { CopyText } from "@/components/CopyText";
import { requireMainOwner } from "@/lib/admin";
import { allSeries, upcomingDates, classPath, dayLabel } from "@/lib/class-series";
import { SITE_URL } from "@/lib/public/site";

export const metadata = { title: "Free classes" };
export const dynamic = "force-dynamic";

/** Main owner: every free class, each with its own link (2026-12-25). */
export default async function FreeClassesList() {
  await requireMainOwner({ page: true });
  const list = await allSeries();
  const dates = await Promise.all(list.map((s) => upcomingDates(s.id)));
  const host = SITE_URL.replace(/^https?:\/\//, "");
  return (
    <>
      <AdminHead eyebrow="Professional Outreach" title="Free classes" />
      <div className="row" style={{ gap: 8 }}><Link className="btn" href="/admin/free-classes/new" style={{ width: "auto" }}>+ New free class</Link></div>
      <div className="card small" style={{ gap: 4 }}>
        <span>Set up a class, add as many dates as you want, preview it as students and pros see it, then tap <b>Publish live</b>. Each class gets its own link the moment you save it. People sign in or create their account the normal way, their seat is held until they&apos;re verified (or approved with their ID checked), then they have 24 hours to sign up. Models sign the waiver (a parent or guardian for under 18). Professionals also need an open First In spot in their city.</span>
      </div>
      {list.map((s, i) => (
        <div key={s.id} className="card" style={{ gap: 6 }}>
          <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link href={`/admin/free-classes/${s.id}`} className="b" style={{ color: "inherit", fontSize: 16 }}>{s.title}</Link>
            <span className={`tag ${s.status === "published" ? "ok" : ""}`}>{s.status === "published" ? "Live" : "Draft"}</span>
          </div>
          <span className="xs muted">Students see: {s.studentTitle?.trim() || "— add a model call name"}</span>
          <span className="small muted">{dates[i].length ? `${dates[i].length} upcoming date${dates[i].length === 1 ? "" : "s"} · next ${dayLabel(dates[i][0].startsAt)}` : "No upcoming dates"}</span>
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="small">Professionals: {host}{classPath(s, "pro")}</span><CopyText text={`${SITE_URL}${classPath(s, "pro")}`} label="Copy" />
          </div>
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="small">Students: {host}{classPath(s, "student")}</span><CopyText text={`${SITE_URL}${classPath(s, "student")}`} label="Copy" />
          </div>
          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            <Link className="link small" href={`/admin/free-classes/${s.id}`}>Edit &amp; roster</Link>
            <Link className="link small" href={`/admin/free-classes/${s.id}/preview?as=student`}>Preview as a student</Link>
            <Link className="link small" href={`/admin/free-classes/${s.id}/preview?as=pro`}>Preview as a professional</Link>
          </div>
        </div>
      ))}
    </>
  );
}
