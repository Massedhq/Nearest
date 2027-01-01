import { eq } from "drizzle-orm";
import { db, bookings, consentForms } from "@/db";
import { TEMPLATES, agreements, lastAnswers, minorInfo, proShownName, questionsFor, responseByGuardianToken, risksFor, type TemplateKey } from "@/lib/consent";
import { fmtDate, fmtTime } from "@/lib/time";
import { ConsentFill } from "@/components/consent/ConsentFill";
import { signConsentAsGuardian } from "@/app/consent-actions";

export const metadata = { title: "Consent form — Nearest", robots: { index: false, follow: false } };

/** Public: a parent/guardian fills out and signs a consent form for a student under 18 (link from email). */
export default async function GuardianConsent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await responseByGuardianToken(token);
  const b = r ? await db.query.bookings.findFirst({ where: eq(bookings.id, r.bookingId) }) : null;
  const f = r?.formId ? await db.query.consentForms.findFirst({ where: eq(consentForms.id, r.formId) }) : null;
  if (!r || !b || !f || r.status !== "pending_guardian") {
    return <div className="scr"><div className="body"><h1 className="disp h1">Consent form</h1><div className="card small">This link was already used or is no longer active. If the form still needs signing, ask your student to send it again from their appointment.</div></div></div>;
  }
  const [pro, m] = await Promise.all([proShownName(b.proId), minorInfo(r.clientId)]);
  const t = TEMPLATES[f.templateKey as TemplateKey];
  return (
    <div className="scr">
      <div className="body">
        <span className="xs muted">NEAREST</span>
        <h1 className="disp h1">{f.title}</h1>
        <div className="card small">{m.first} booked <b>{b.serviceName}</b> with {pro} on {fmtDate(b.startsAt)} at {fmtTime(b.startsAt)}. Because they&apos;re under 18, please answer for them and sign. Only {pro} and Nearest can see the answers.</div>
        {t?.intro && <p className="small muted">{t.intro}</p>}
        <ConsentFill action={signConsentAsGuardian} hidden={{ token }} questions={questionsFor(f)} prev={await lastAnswers(r.clientId, b.proId, f.templateKey)}
          agreements={agreements({ risks: risksFor(f.templateKey) }, pro, m.first)} guardian who="parent or legal guardian" />
      </div>
    </div>
  );
}
