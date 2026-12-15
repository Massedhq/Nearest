import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { promoAction } from "@/app/admin/co-actions";
import { PROMO_STATUS } from "@/lib/co/constants";

export const metadata = { title: "Business Promotion" };
export const dynamic = "force-dynamic";

export default async function Promotion({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams;
  const st = PROMO_STATUS[sp.status ?? ""] ? sp.status! : "";
  const rows = (await db.execute(sql`select p.*, b.name bname, b.category, b.city bcity, b.business_id bid_text from co_promotions p join co_businesses b on b.id = p.business_id
    where p.campaign_id = ${c.id} ${st ? sql`and p.status = ${st}` : sql`and p.status <> 'not_authorized'`} order by case p.status when 'review' then 0 when 'granted' then 1 when 'approved' then 2 when 'pending' then 3 else 4 end, b.name`)).rows as Record<string, unknown>[];
  const F = (p: Record<string, unknown>, k: string, col: string, l: string) => <label key={k} className="col g4 xs">{l}<input className="field" name={k} defaultValue={String(p[col] ?? "")} /></label>;
  const btn = (id: string, act: string, l: string, ghost = true) => <ActionForm key={act} action={promoAction} submitLabel={l} buttonClass={`btn${ghost ? " ghost" : ""} sm`} className="col"><input type="hidden" name="id" value={id} /><input type="hidden" name="act" value={act} /></ActionForm>;
  return (
    <CoShell active="promotion" title="Business Promotion" campaign={c} campaigns={campaigns} back="/admin/co/promotion">
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <Link className={`chip${!st ? " on" : ""}`} href="/admin/co/promotion">All with an answer</Link>
        {Object.entries(PROMO_STATUS).map(([k, l]) => <Link key={k} className={`chip${st === k ? " on" : ""}`} href={`/admin/co/promotion?status=${k}`}>{l}</Link>)}
        <a className="link xs" href="/api/admin/co/export?type=promotions">Permissions (CSV)</a><a className="link xs" href="/api/admin/co/export?type=listings">Approved listings (CSV)</a>
      </div>
      <p className="xs muted" style={{ margin: 0 }}>Promotion is separate from taking part. Nothing is published automatically — review each listing, approve it, then publish. Published listings show on Nearest&apos;s Community Supporters list with public details only (never contacts, notes, card details or anything private).</p>
      {rows.map((p) => {
        const id = String(p.id); const status = String(p.status);
        const perms = [p.logo_ok && "Logo", p.storefront_ok && "Storefront photo", p.interior_ok && "Interior photo", p.provided_photos_ok && "Photos they send"].filter(Boolean).join(", ") || "No logo or photos";
        return (
          <section key={id} className="card col g8">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <span className="b"><Link className="link" href={`/admin/co/businesses/${p.business_id}`}>{String(p.bname)}</Link> <span className="xs muted">{String(p.bid_text)} · {String(p.bcity ?? "")}</span></span>
              <span className={`tag ${status === "published" ? "ok" : status === "withdrawn" ? "bad" : status === "review" ? "warn" : ""}`}>{PROMO_STATUS[status]}</span>
            </div>
            <span className="xs">Permission from {String(p.rep_name ?? "—")}{p.rep_position ? ` (${p.rep_position})` : ""}{p.permission_date ? ` on ${p.permission_date}` : ""} · May use: {perms}{p.preferences ? ` · Wishes: ${p.preferences}` : ""}</span>
            <details><summary className="xs link">Public listing details</summary>
              <ActionForm action={promoAction} submitLabel="Save listing" buttonClass="btn sm">
                <input type="hidden" name="id" value={id} /><input type="hidden" name="act" value="save" />
                <div className="grid2">{F(p, "publicName", "public_name", "Name shown")}{F(p, "street", "street", "Street")}{F(p, "suite", "suite", "Suite")}{F(p, "city", "city", "City")}{F(p, "state", "state", "State")}{F(p, "zip", "zip", "ZIP")}{F(p, "phone", "phone", "Public phone")}{F(p, "website", "website", "Website")}{F(p, "instagram", "instagram", "Instagram")}{F(p, "facebook", "facebook", "Facebook")}{F(p, "imageUrl", "image_url", "Logo / photo link (https, only with permission)")}</div>
                <label className="col g4 xs">Short description<textarea className="field" name="description" rows={2} defaultValue={String(p.description ?? "")} /></label>
              </ActionForm>
            </details>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {["review", "granted", "unpublished"].includes(status) && btn(id, "approve", "Approve listing", false)}
              {["approved", "unpublished"].includes(status) && btn(id, "publish", "Publish", false)}
              {status === "published" && btn(id, "unpublish", "Unpublish")}
              {status !== "withdrawn" && btn(id, "withdraw", "Permission withdrawn")}
              {btn(id, "remove", "Remove")}
            </div>
          </section>
        );
      })}
      {!rows.length && <p className="muted small">Nothing here yet.</p>}
    </CoShell>
  );
}
