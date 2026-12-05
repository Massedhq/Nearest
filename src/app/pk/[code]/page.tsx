import Link from "next/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Nearest GRANTED", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * A store's poster QR (usenearest.com/live?store=<code> → here; the old /pk/<code> link still works) (2026-12-03/04). Recognizes the store and the card(s) waiting there;
 * "Claim the Gold Card" → /gc/<card> (vote → account → verification → back to the card, where the employee releases it).
 */
export default async function StoreQr({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const store = /^[0-9a-f]{10,16}$/.test(code)
    ? (await db.execute(sql`select id, name, city_name, active from pass_pickups where qr_code = ${code} limit 1`)).rows[0] as { id: string; name: string; city_name: string | null; active: boolean } | undefined
    : undefined;
  const cards = store?.active ? (await db.execute(sql`select b.pass_code, b.pass_label, b.purpose, b.count, b.claimed from nearest_card_batches b join pass_campaigns c on c.id = b.pass_campaign_id
      where b.pass_pickup_id = ${store.id} and b.purpose in ('gold','platinum') and b.status = 'active' and not b.draft and c.status = 'active' and b.claimed < b.count and b.valid_thru >= now()
        and not exists (select 1 from pass_holds h where h.card_id = b.id and h.status in ('linked','holding'))
      order by b.purpose, b.created_at`)).rows as { pass_code: string; pass_label: string | null; purpose: string; count: number; claimed: number }[] : [];
  // One card waiting here → straight into the claim (vote → account → verify → the employee releases it).
  if (cards.length === 1) redirect(`/gc/${cards[0].pass_code}`);
  return (
    <div className="scr">
      <div className="body" style={{ gap: 14, maxWidth: 480, margin: "0 auto", width: "100%" }}>
        <span className="eyebrow" style={{ textAlign: "center", marginTop: 24 }}>Nearest GRANTED</span>
        {!store ? (
          <div className="card" style={{ gap: 8 }}><b>We don&apos;t recognize this QR code.</b><span className="small muted">Find a card waiting near you on Nearest LIVE.</span><Link className="btn" href="/live">Open Nearest LIVE</Link></div>
        ) : (
          <>
            <div className="card" style={{ gap: 8 }}>
              <span className="row small" style={{ gap: 6, color: "#9FD8B8", fontWeight: 700 }}><Icon name="check" size="s" /> Store recognized</span>
              <b className="disp h3" style={{ margin: 0 }}>{store.name}{store.city_name ? ` · ${store.city_name}` : ""}</b>
              {!cards.length && <span className="small muted">No card is waiting here right now. Check Nearest LIVE for another store nearby.</span>}
            </div>
            {cards.map((c) => (
              <div key={c.pass_code} className="card" style={{ gap: 10, border: `1.5px solid ${c.purpose === "gold" ? "#E3C58A" : "#C9CED6"}` }}>
                <span className="eyebrow">{c.purpose === "gold" ? "For students" : "For beauty professionals"}</span>
                <b className="disp h3" style={{ margin: 0 }}>{c.pass_label ?? (c.purpose === "gold" ? "Gold Card" : "Platinum Card")}</b>
                <span className="small">{c.purpose === "gold" ? "One free service" : "A guaranteed spot"} · {Math.max(0, c.count - c.claimed)} of {c.count} claims left</span>
                <Link className="btn" href={`/gc/${c.pass_code}`}>{c.purpose === "gold" ? "Claim the Gold Card" : "Claim the Platinum Card"}</Link>
              </div>
            ))}
            {!cards.length && <Link className="btn ghost" href="/live">Open Nearest LIVE</Link>}
          </>
        )}
      </div>
    </div>
  );
}
