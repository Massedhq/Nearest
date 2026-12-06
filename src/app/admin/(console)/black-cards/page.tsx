import { desc } from "drizzle-orm";
import { db, cardHelpers } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { BlackCardsHub } from "@/components/BlackCardsHub";
import { requireMainOwner } from "@/lib/admin";
import { addCardHelper, removeCardHelper } from "@/app/black-card-actions";

export const metadata = { title: "Black & Golden Cards" };
export const dynamic = "force-dynamic";

/**
 * Admin → Black Cards (2026-12-05, owner: one place, its own tab). Main owner only. The same screen the Black Card helper
 * sees at /granted, plus helper logins at the bottom.
 */
export default async function BlackCardsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const type = (await searchParams).type === "gold" ? "gold" : "black";
  await requireMainOwner({ page: true });
  const helpers = await db.select().from(cardHelpers).orderBy(desc(cardHelpers.createdAt));
  return (
    <>
      <AdminHead eyebrow="GRANTED" title="Black & Golden Cards" />
      <BlackCardsHub role="owner" base="/admin/black-cards" type={type} />
      <section className="card" style={{ gap: 10, marginTop: 18 }} id="helpers">
        <h3 className="eyebrow" style={{ margin: 0 }}>Card helpers (usenearest.com/granted)</h3>
        <span className="xs muted">A helper has her own login. She signs in at usenearest.com/sign-in and lands on usenearest.com/granted — this same Black & Golden Cards screen (stores, put a card at a store, activate, check a store&apos;s number; she can&apos;t change a Golden Card&apos;s value) plus Nearest LIVE. Nothing else in Nearest.</span>
        {helpers.map((h) => (
          <div key={h.id} className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
            <span className="small"><b>{h.name}</b> · {h.email} <span className={`tag ${h.status === "active" ? "ok" : ""}`}>{h.status === "active" ? "Can sign in" : "Removed"}</span></span>
            <form action={removeCardHelper}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value={h.status === "active" ? "off" : "on"} /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>{h.status === "active" ? "Remove access" : "Give access back"}</button></form>
          </div>
        ))}
        <details className="card" open={helpers.length === 0}><summary className="link small">+ Make a helper login</summary>
          <ActionForm action={addCardHelper} submitLabel="Make the login">
            <div className="grid2">
              <div className="field"><label>Her name</label><input name="name" maxLength={80} required /></div>
              <div className="field"><label>Her own email</label><input name="email" type="email" maxLength={160} required /></div>
            </div>
            <div className="field"><label>Password (blank = we make one)</label><input name="password" maxLength={128} autoComplete="new-password" /></div>
            <label className="check"><input type="checkbox" name="sendEmail" defaultChecked /> Email her the sign-in link, email and password</label>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
