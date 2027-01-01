import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, bookings, consentResponses } from "@/db";
import { requireBooker } from "@/lib/student";
import { TEMPLATES, agreements, formsForBooking, lastAnswers, minorInfo, proShownName, questionsFor, risksFor, SIGNABLE, type TemplateKey } from "@/lib/consent";
import { fmtDate, fmtTime } from "@/lib/time";
import { ConsentFill } from "@/components/consent/ConsentFill";
import { signConsent, sendConsentToGuardian } from "@/app/consent-actions";

export const metadata = { title: "Consent form" };

export default async function ConsentPage({ params, searchParams }: { params: Promise<{ id: string; formId: string }>; searchParams: Promise<{ sent?: string; err?: string }> }) {
  const { id, formId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f-]{36}$/.test(formId)) notFound();
  const { user } = await requireBooker();
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.studentId, user.id)) });
  if (!b) notFound();
  const f = (await formsForBooking(b)).find((x) => x.id === formId);
  if (!f) notFound();
  const [resp, pro, m] = await Promise.all([
    db.query.consentResponses.findFirst({ where: and(eq(consentResponses.bookingId, b.id), eq(consentResponses.formId, f.id)) }),
    proShownName(b.proId), minorInfo(user.id),
  ]);
  const t = TEMPLATES[f.templateKey as TemplateKey];
  const open = SIGNABLE.includes(b.status) && !b.finishedAt;
  return (
    <div className="scr">
      <div className="body">
        <Link className="link small" href={`/bookings/${b.id}`}>← Back to my appointment</Link>
        <span className="xs muted">{b.serviceName} · {fmtDate(b.startsAt)} · {fmtTime(b.startsAt)} · with {pro}</span>
        <h1 className="disp h1">{f.title}</h1>
        {resp?.status === "signed" ? (
          <div className="card"><span className="tag ok" style={{ alignSelf: "flex-start" }}>Form signed</span><span className="small">Signed {resp.signedAt ? `${fmtDate(resp.signedAt)} at ${fmtTime(resp.signedAt)}` : ""} by {resp.signerName}. {pro} can read it before your appointment.</span></div>
        ) : !open ? (
          <div className="card small">This appointment is no longer open for forms.</div>
        ) : m.minor ? (
          <div className="card" style={{ gap: 10 }}>
            <b>Your parent or guardian signs this form</b>
            <span className="small muted">Because you&apos;re under 18, we email your parent or guardian a link. They answer a few health questions and sign — it takes about 2 minutes. Check-in opens once it&apos;s signed.</span>
            {m.guardianEmail ? (
              <form action={sendConsentToGuardian} className="col" style={{ gap: 8 }}>
                <input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="formId" value={f.id} />
                <button className="btn">{resp?.status === "pending_guardian" ? "Send it to them again" : "Email my parent or guardian"}</button>
                <span className="xs muted">It goes to the parent or guardian email on your account.</span>
              </form>
            ) : <span className="small err">We don&apos;t have a parent or guardian email on your account. Contact support@usenearest.com.</span>}
            {sp.sent && <span className="small">Sent. Ask them to check their email (and spam folder).</span>}
            {sp.err && <span className="small err">We couldn&apos;t send it. Contact support@usenearest.com.</span>}
          </div>
        ) : (
          <>
            <p className="small muted">{t?.intro ?? "A few questions before your appointment."} Only {pro} and Nearest can see your answers.</p>
            <ConsentFill action={signConsent} hidden={{ bookingId: b.id, formId: f.id }} questions={questionsFor(f)} prev={await lastAnswers(user.id, b.proId, f.templateKey)}
              agreements={agreements({ risks: risksFor(f.templateKey) }, pro, null)} />
          </>
        )}
      </div>
    </div>
  );
}
