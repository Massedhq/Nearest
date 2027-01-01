import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, bookings } from "@/db";
import { requirePro } from "@/lib/pro";
import { responsesForBooking, flagged } from "@/lib/consent";
import { fmtDate, fmtTime } from "@/lib/time";

export const metadata = { title: "Consent form answers" };
export const dynamic = "force-dynamic";

/** Every answer on the signed consent forms for one appointment (the pro only — assistants can't open health answers). */
export default async function ConsentAnswers({ params }: { params: Promise<{ id: string }> }) {
  const { user, assisting } = await requirePro({ assistant: true });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (assisting) redirect(`/pro/appointments/${id}`);
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.proId, user.id)) });
  if (!b) notFound();
  const rows = (await responsesForBooking(b.id)).filter((r) => r.status === "signed");
  return (
    <div className="scr">
      <div className="body">
        <Link className="link small" href={`/pro/appointments/${b.id}`}>← Back to the appointment</Link>
        <h1 className="disp h1">Consent form answers</h1>
        <span className="xs muted">{b.serviceName} · {fmtDate(b.startsAt)} · {fmtTime(b.startsAt)}</span>
        {!rows.length && <div className="card small">No signed forms yet.</div>}
        {rows.map((r) => {
          const yes = flagged(r);
          return (
            <div key={r.id} className="card" style={{ gap: 10 }}>
              <span className="row" style={{ justifyContent: "space-between", gap: 10 }}><b>{r.title}</b><span className="tag ok">Signed</span></span>
              <span className="xs muted">Signed {r.signedAt ? `${fmtDate(r.signedAt)} at ${fmtTime(r.signedAt)}` : ""} by {r.signerName}{r.signer === "guardian" ? ` (parent or guardian${r.signerRelationship ? ` — ${r.signerRelationship}` : ""})` : ""}</span>
              {yes.length > 0 && <b className="small">Answered Yes</b>}
              {yes.map((a) => <span key={a.id} className="small cq-flag"><b>{a.q}</b><br />Yes{a.detail ? ` — ${a.detail}` : ""}</span>)}
              <b className="small">Answered No</b>
              {r.answers.filter((a) => !a.yes).map((a) => <span key={a.id} className="xs muted">{a.q} — No</span>)}
              <a className="btn ghost sm" href={`/api/consent/${r.id}`}>Download signed PDF</a>
            </div>
          );
        })}
        <span className="xs muted">Private health information. Only you and Nearest can open it. Don&apos;t share or screenshot it.</span>
      </div>
    </div>
  );
}
