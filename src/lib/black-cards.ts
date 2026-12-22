import "server-only";
import { redirect } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, cardHelpers, nearestCardBatches, passCampaigns, passPickups, users } from "@/db";

/**
 * BLACK CARDS — one page (2026-12-05, owner: "I need to find it easy and it should not be located inside anything else").
 * Admin → Black Cards (/admin/black-cards, main owner) and the Black Card helper's own login (/granted) show the SAME
 * screen (src/components/BlackCardsHub.tsx):
 *  - Card claims: every time a Black Card is registered to a student account (city, date, which stop) — the owner and
 *    helpers also get an email (and the owner a bell) the moment it happens (notifyClaim, called from the relay).
 *  - Cards: make a card (name, how many times it can be passed, what each claim is worth: one free service or $ off),
 *    its tap link, activate / pause, put it at a store.
 *  - Stores: name and address (since 2026-12-22 no secret number is needed — the student taps Activate),
 *    "Show on the map" (name + city only) and "Materials dropped off" (the street address shows on Nearest LIVE).
 *  - (Retired 2026-12-22) Check a store's secret number.
 * The pass-the-card relay itself (src/lib/relay.ts) is unchanged. Black Cards are their own inventory: each claim makes the
 * student's own voucher from that card — never from the GRANTED certificate vouchers or the scratch-off mix.
 * The single hidden campaign behind every Black Card is made automatically (ensureBlackCampaign); campaign rules
 * (hours to pass, days to verify) stay on Admin → Black Card relay settings (/admin/gold).
 */
export const STORE_PIN = /^\d{6}$/;
export const BLACK_VALUE = { discountMin: 500, discountMax: 4000 };

export type CardActor = { userId: string; role: "owner" | "helper"; name: string | null };

/** The main owner or an active Black Card helper — nobody else. */
export async function cardActor(): Promise<CardActor | null> {
  const { getViewer } = await import("@/lib/viewer");
  const v = await getViewer().catch(() => null);
  if (!v?.user) return null;
  const { mainOwnerId } = await import("./partner");
  if (v.admin && (await mainOwnerId()) === v.user.id) return { userId: v.user.id, role: "owner", name: v.user.firstName ?? null };
  const h = await helperFor(v.user.id);
  return h ? { userId: v.user.id, role: "helper", name: h.name } : null;
}

export async function helperFor(userId: string) {
  return (await db.query.cardHelpers.findFirst({ where: and(eq(cardHelpers.userId, userId), eq(cardHelpers.status, "active")) })) ?? null;
}

export async function requireCardHelper() {
  const a = await cardActor();
  if (!a) redirect("/sign-in?redirect_url=/granted");
  if (a.role === "owner") redirect("/admin/black-cards");
  return a;
}

/** The one campaign every Black Card hangs on. Made (active) the first time it's needed. */
export async function ensureBlackCampaign(byUserId: string) {
  const [c] = await db.select().from(passCampaigns).where(and(eq(passCampaigns.kind, "gold"), sql`${passCampaigns.status} <> 'stopped'`)).orderBy(desc(passCampaigns.createdAt)).limit(1);
  if (c) {
    if (c.status === "draft") { await db.update(passCampaigns).set({ status: "active" }).where(eq(passCampaigns.id, c.id)); return { ...c, status: "active" }; }
    return c; // a paused campaign stays paused — the page says so
  }
  const end = new Date(); end.setUTCFullYear(end.getUTCFullYear() + 2);
  const [n] = await db.insert(passCampaigns).values({ kind: "gold", name: "GRANTED Black Card", status: "active", validThru: end, createdBy: byUserId }).returning();
  return n;
}

export const valueLine = (kind: string, amountCents: number) => (kind === "free" ? "One free service" : `$${Math.round(amountCents / 100)} off a service`);

/** Stores that were already on the map before "Materials dropped off" existed keep showing their address (runs once). */
export async function backfillMaterials() {
  const r = await db.execute(sql`insert into platform_settings (key, value) values ('black.materials_backfill', 'true'::jsonb) on conflict do nothing returning key`);
  if (r.rows.length) await db.execute(sql`update pass_pickups set materials_at = created_at where public and materials_at is null`);
}

/**
 * Everything the Black & Golden Cards page shows. Never student account numbers; helpers don't see student names.
 * Stores are split in two: Available (no card waiting there) and Assigned (a Black or Golden Card is waiting there).
 * A store holds one card at a time.
 */
export async function blackCardsData(role: "owner" | "helper") {
  const { abs } = await import("./public/site");
  await backfillMaterials().catch(() => undefined);
  const { ensureGolden, goldenLabel, goldenValue } = await import("./golden");
  await ensureGolden().catch(() => undefined);
  const { relayLabel } = await import("./relay");
  const rows = (await db.execute(sql`select b.id, b.shared_number, b.shared_code, b.pass_label, b.kind, b.amount_cents, b.count, b.claimed, b.status, b.draft, b.pass_code, b.pass_pickup_id, b.created_at,
      p.name as store, p.city_name as store_city, g.id as golden_id,
      exists (select 1 from pass_holds h where h.card_id = b.id and h.status in ('linked','holding')) as moving,
      (select h2.city_name from pass_holds h2 where h2.card_id = b.id and h2.status in ('holding','confirmed','last') order by h2.seq desc limit 1) as last_city
    from nearest_card_batches b left join pass_pickups p on p.id = b.pass_pickup_id left join golden_cards g on g.relay_batch_id = b.id
    where b.purpose = 'gold' and b.status not in ('retired','stopped') order by b.created_at`)).rows as {
      id: string; shared_number: string | null; shared_code: string | null; pass_label: string | null; kind: string; amount_cents: number; count: number; claimed: number; status: string; draft: boolean; pass_code: string | null; pass_pickup_id: string | null;
      store: string | null; store_city: string | null; golden_id: string | null; moving: boolean; last_city: string | null }[];
  // The printed number + code (2026-12-22) are for the main owner only — helpers never see them.
  const card = (c: (typeof rows)[number]) => ({ ...c, shared_number: role === "owner" ? c.shared_number : null, shared_code: role === "owner" ? c.shared_code : null, label: relayLabel(c.pass_label), tapLink: c.pass_code ? abs(`/live?card=${c.pass_code}`) : null, value: valueLine(c.kind, c.amount_cents) });
  const cards = rows.filter((c) => !c.golden_id).map(card);
  const relayOf = new Map(rows.filter((c) => c.golden_id).map((c) => [c.golden_id as string, card(c)]));
  const goldenRows = await db.execute(sql`select g.*, u.first_name from golden_cards g left join users u on u.id = g.claimed_by order by g.seq`);
  const golden = (goldenRows.rows as Record<string, unknown>[]).map((g) => {
    const v = { perk: String(g.perk), freeCount: Number(g.free_count), percentBp: Number(g.percent_bp), months: g.months == null ? null : Number(g.months) };
    return {
      id: String(g.id), seq: Number(g.seq), label: goldenLabel(Number(g.seq)), ...v, value: goldenValue(v), status: String(g.status),
      claimedCity: (g.claimed_city as string | null) ?? null, claimedAt: g.claimed_at ? String(g.claimed_at) : null, perkEndsAt: g.perk_ends_at ? String(g.perk_ends_at) : null,
      who: role === "owner" && g.first_name ? String(g.first_name) : g.claimed_by ? "A student" : null, relay: relayOf.get(String(g.id)) ?? null,
    };
  });
  const stores = await db.select().from(passPickups).where(eq(passPickups.kind, "business")).orderBy(passPickups.cityName, passPickups.name);
  const waitingAt = new Map<string, { label: string; golden: boolean }>();
  for (const c of rows) if (c.pass_pickup_id && !c.moving && c.claimed < c.count) waitingAt.set(c.pass_pickup_id, { label: relayLabel(c.pass_label), golden: !!c.golden_id });
  const claims = (await db.execute(sql`select h.id, h.seq, h.status, h.via, h.city_name, coalesce(h.ready_at, h.linked_at) as at, b.pass_label, b.count, b.claimed, u.first_name,
      exists (select 1 from golden_cards gx where gx.relay_batch_id = b.id) as golden
    from pass_holds h join nearest_card_batches b on b.id = h.card_id join users u on u.id = h.user_id
    where b.purpose = 'gold' and h.status in ('holding','confirmed','last') order by coalesce(h.ready_at, h.linked_at) desc limit 60`)).rows as {
      id: string; seq: number; status: string; via: string; city_name: string | null; at: string; pass_label: string | null; count: number; claimed: number; first_name: string | null; golden: boolean }[];
  return {
    cards, golden,
    stores: stores.map((p) => ({ ...p, waiting: waitingAt.get(p.id) ?? null })),
    claims: claims.map((c) => ({ ...c, label: relayLabel(c.pass_label), who: role === "owner" && c.first_name ? c.first_name : `Student #${c.seq}` })),
  };
}

/** Stores that can take a card right now: active, and no card waiting there (one card per store). */
export async function freeStore(storeId: string, exceptCardId?: string) {
  const p = await db.query.passPickups.findFirst({ where: eq(passPickups.id, storeId) });
  if (!p || p.kind !== "business" || !p.active) return null;
  const busy = (await db.execute(sql`select 1 from nearest_card_batches b where b.pass_pickup_id = ${storeId} and b.purpose = 'gold' and b.status not in ('retired','stopped','maxed')
      and b.claimed < b.count ${exceptCardId ? sql`and b.id <> ${exceptCardId}` : sql``} limit 1`)).rows.length;
  return busy ? null : p;
}

/** A Black Card was just registered to a student account → bell + email to the main owner, email to every helper. */
export async function notifyClaim(cardId: string, city: string | null, last: boolean) {
  const card = await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, cardId) });
  if (!card || card.purpose !== "gold") return;
  const { relayLabel } = await import("./relay");
  const label = relayLabel(card.passLabel);
  const title = `${label} was registered to a student account`;
  const body = `${city ? `In ${city}. ` : ""}${card.claimed} of ${card.count} claims used${last ? " — that was the last one." : `, ${Math.max(0, card.count - card.claimed)} left.`}`;
  const { mainOwnerId } = await import("./partner");
  const owner = await mainOwnerId();
  const app = process.env.APP_URL || "https://usenearest.com";
  const { sendEmail } = await import("./email");
  if (owner) {
    const { notifyAdmins } = await import("./outreach");
    await notifyAdmins({ kind: "relay", title, body, href: "/admin/black-cards" }, [owner]).catch(() => undefined);
    const o = await db.query.users.findFirst({ where: eq(users.id, owner), columns: { email: true } });
    await sendEmail({ to: o?.email, subject: title, eyebrow: "Black Cards", heading: title, lines: [body], button: { label: "Open Black Cards", url: `${app}/admin/black-cards` } }).catch(() => undefined);
  }
  const helpers = await db.select().from(cardHelpers).where(eq(cardHelpers.status, "active"));
  const { inbox } = await import("./inbox");
  for (const h of helpers) {
    await inbox(h.userId, { kind: "relay", title, body, href: "/granted" }).catch(() => undefined);
    await sendEmail({ to: h.email, subject: title, eyebrow: "Black Cards", heading: title, lines: [`Hi ${h.name},`, body], button: { label: "Open Black Cards", url: `${app}/granted` } }).catch(() => undefined);
  }
}
