import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { getTerms, RISK_TITLE } from "@/lib/classroom";
import { saveClassroomTerms } from "@/app/admin/classroom-actions";
import { TermsSections } from "@/components/classroom/TermsSections";

export const metadata = { title: "Nearest Classroom — Terms" };
export const dynamic = "force-dynamic";

/** Main owner: edit the Classroom Terms. Saving makes a new version that everyone enrolled signs before their next workshop. */
export default async function ClassroomTermsAdmin({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireMainOwner({ page: true });
  const t = await getTerms();
  const q = await searchParams;
  return (
    <>
      <AdminHead eyebrow="Nearest Classroom" title="Terms & Conditions" right={<Link className="link small" href="/admin/classroom">← Nearest Classroom</Link>} />
      {q.msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{q.msg}</span></div>}
      {q.err && <div className="card bad small" style={{ marginBottom: 12 }}><span>{q.err}</span></div>}
      <div className="card small" style={{ gap: 4, marginBottom: 14 }}>
        <span>Current version <b>{t.version}</b>. Saving any change makes a new version — everyone enrolled is asked to read and sign it before their next workshop. Earlier signed versions stay on each person&apos;s record.</span>
        <span className="muted">The section titled &quot;{RISK_TITLE}&quot; shows in a box on the enrollment screen. Blank lines start a new paragraph.</span>
        <Link className="link small" href="/classroom/terms" target="_blank">See it as participants do</Link>
      </div>
      <form action={saveClassroomTerms} className="col" style={{ gap: 12 }}>
        <TermsSections initial={t.sections} />
        <button className="btn" style={{ width: "auto", alignSelf: "flex-start" }}>Save as a new version</button>
      </form>
    </>
  );
}
