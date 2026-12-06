import { desc } from "drizzle-orm";
import { db, cardHelpers } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { BlackCardsHub } from "@/components/BlackCardsHub";
import { requireMainOwner } from "@/lib/admin";
import { addCardHelper, removeCardHelper } from "@/app/black-card-actions";

export const metadata = { title: "Black Cards" };
export const dynamic = "force-dynamic";

/**
 * Admin → Black Cards (2026-12-05, owner: one place, its own tab). Main owner only. The same screen the Black Card helper
 * sees at /card-team, plus helper logins at the bottom.
 */
export default async function BlackCardsPage() {
  await requireMainOwner({ page: true });
  const helpers = await db.select().from(cardHelpers).orderBy(desc(cardHelpers.createdAt));
  return (
    <>
      <AdminHead eyebrow="GRANTED" title="Black Cards" />
      <BlackCardsHub role="owner" liveBack="/admin/black-cards" />
      <section className="card" style={{ gap: 10, marginTop: 18 }} id="helpers">
        <h3 className="eyebrow" style={{ margin: 0 }}>Black Card helpers</h3>
        <span className="xs muted">A helper has her own login that opens ONLY this Black Cards screen (stores, cards, activate, put a card at a store, check a store&apos;s number) and Nearest LIVE. Nothing else in Nearest.</span>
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
