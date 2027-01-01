import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, proServices } from "@/db";
import { requirePro } from "@/lib/pro";
import { proForms, MAX_EXTRA } from "@/lib/consent";
import { ActionForm } from "@/components/ActionForm";
import { ExtraQuestions } from "@/components/consent/ExtraQuestions";
import { saveConsentForm } from "@/app/pro/consent-actions";

export const metadata = { title: "Consent forms" };

/** Menu → Consent forms: turn on ready-made client consent forms per service and add your own questions. */
export default async function ConsentFormsPage() {
  const { user } = await requirePro({ assistant: true });
  const [forms, svc] = await Promise.all([
    proForms(user.id),
    db.select({ name: proServices.name }).from(proServices).where(and(eq(proServices.userId, user.id), eq(proServices.active, true))),
  ]);
  const names = [...new Set(svc.map((s) => s.name))].sort((a, b) => a.localeCompare(b));
  return (
    <div className="scr">
      <div className="body">
        <Link className="link small" href="/pro/business">← Back to Menu</Link>
        <h1 className="disp h1">Consent forms</h1>
        <p className="small muted">Turn on a form for any service that needs one. Clients sign it after booking and before check-in — you can&apos;t start the service until it&apos;s signed. Under 18, their parent or guardian signs by email. Answers are private: only you and Nearest can open them.</p>
        {!names.length && <div className="card small">Add your services first (Menu → Services &amp; prices), then pick which ones use each form.</div>}
        {forms.map(({ template: t, row }) => (
          <details key={t.key} className="card" open={Boolean(row?.active)}>
            <summary className="row" style={{ justifyContent: "space-between", gap: 10, cursor: "pointer" }}>
              <span className="col" style={{ gap: 2 }}><b>{t.title}</b><span className="xs muted">{t.group} · {t.questions.length + (row?.extra.length ?? 0)} questions</span></span>
              <span className={`tag ${row?.active ? "ok" : ""}`}>{row?.active ? "On" : "Off"}</span>
            </summary>
            {row?.active && row.services.length > 0 && <span className="xs muted">Used on: {row.services.join(", ")}</span>}
            <ActionForm action={saveConsentForm} className="col g16">
              <input type="hidden" name="template" value={t.key} />
              <label className="check"><input type="checkbox" name="active" defaultChecked={Boolean(row?.active)} /><span className="small b">Use this form</span></label>
              <div className="col" style={{ gap: 6 }}>
                <span className="small b">Services that use it</span>
                {names.map((n) => (
                  <label key={n} className="check"><input type="checkbox" name="services" value={n} defaultChecked={Boolean(row?.services.some((s) => s.toLowerCase() === n.toLowerCase()))} /><span className="small">{n}</span></label>
                ))}
              </div>
              <details>
                <summary className="link small">Preview the questions</summary>
                <ol className="small" style={{ margin: "8px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  {t.questions.map((q) => <li key={q.id}>{q.q}</li>)}
                </ol>
                <p className="xs muted" style={{ marginTop: 8 }}>Clients also confirm their answers are true and agree to the risks: {t.risks}</p>
              </details>
              <ExtraQuestions initial={row?.extra.map((e) => e.text) ?? []} max={MAX_EXTRA} />
            </ActionForm>
          </details>
        ))}
      </div>
    </div>
  );
}
