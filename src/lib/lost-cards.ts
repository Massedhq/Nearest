import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, passLostReports, users } from "@/db";

/**
 * LOST CARDS (2026-12-04, owner): anyone can report a Gold or Platinum card lost, damaged or not working from Nearest
 * LIVE (the card's detail panel). The main owner gets a bell + email and handles it in Admin → Card locations:
 * "Send a new card to <the store where it started>" (the old card is retired, its remaining claims move to a new card
 * at that same store) or "Found it — close". Reporters never see anyone's details; contact info stays private.
 */
export const LOST_WHAT = { lost: "Lost", damaged: "Damaged", not_working: "Tap isn't working", other: "Something else" } as const;
export type LostWhat = keyof typeof LOST_WHAT;
const PER_IP_HOUR = 5;

export async function reportLost(i: { cardId: string; what: string; note?: string; contact?: string; userId?: string | null; ip?: string | null }): Promise<{ ok: string } | { error: string }> {
  const what = (i.what in LOST_WHAT ? i.what : "lost") as LostWhat;
  if (!/^[0-9a-f-]{36}$/.test(i.cardId)) return { error: "Pick the card on the map first." };
  const card = (await db.execute(sql`select id, pass_label, purpose, status from nearest_card_batches where id = ${i.cardId} and purpose in ('gold','platinum')`)).rows[0] as { id: string; pass_label: string | null; purpose: string; status: string } | undefined;
  if (!card) return { error: "Card not found." };
  if (i.ip) {
    const n = Number(((await db.execute(sql`select count(*)::int as n from pass_lost_reports where ip = ${i.ip} and created_at > now() - interval '1 hour'`)).rows[0] as { n: number } | undefined)?.n ?? 0);
    if (n >= PER_IP_HOUR) return { error: "Thanks — we already have your reports. Try again later." };
  }
  const already = (await db.execute(sql`select 1 from pass_lost_reports where card_id = ${card.id} and status = 'open' limit 1`)).rows.length > 0;
  await db.insert(passLostReports).values({ cardId: card.id, what, note: (i.note ?? "").trim().slice(0, 500) || null, contact: (i.contact ?? "").trim().slice(0, 120) || null, reporterUserId: i.userId ?? null, ip: i.ip ?? null });
  if (!already) {
    const label = card.pass_label ?? (card.purpose === "platinum" ? "A Platinum Card" : "A Gold Card");
    const title = `${label} reported ${what === "lost" ? "lost" : LOST_WHAT[what].toLowerCase()}`;
    const body = `Someone reported ${label} on Nearest LIVE${i.note ? `: "${i.note.trim().slice(0, 200)}"` : ""}. Open Card locations to send a new card to the store where it started, or close it if it turns up.`;
    const { mainOwnerId } = await import("./partner");
    const owner = await mainOwnerId();
    if (owner) {
      const { notifyAdmins } = await import("./outreach");
      await notifyAdmins({ kind: "relay", title, body, href: "/admin/card-locations#lost" }, [owner]).catch(() => undefined);
      const o = await db.query.users.findFirst({ where: eq(users.id, owner), columns: { email: true } });
      const { sendEmail } = await import("./email");
      await sendEmail({ to: o?.email, subject: title, eyebrow: "GRANTED cards", heading: title, lines: [body] }).catch(() => undefined);
    }
  }
  return { ok: "Thank you — Nearest has been told. If the card is gone, a new one goes back to the store where it started." };
}

/** The store a card started at: its first release, else where it's waiting now. */
export async function originalStore(cardId: string): Promise<{ id: string; name: string; city: string | null } | null> {
  const r = (await db.execute(sql`select p.id, p.name, p.city_name from pass_pickups p where p.id = coalesce(
      (select h.pickup_id from pass_holds h where h.card_id = ${cardId} and h.via = 'release' and h.pickup_id is not null order by h.seq limit 1),
      (select b.pass_pickup_id from nearest_card_batches b where b.id = ${cardId}),
      (select b.pass_pickup_id from nearest_card_batches b where b.pass_replaced_by = ${cardId} limit 1))`)).rows[0] as { id: string; name: string; city_name: string | null } | undefined;
  return r ? { id: r.id, name: r.name, city: r.city_name } : null;
}

export type LostRow = { id: string; cardId: string; label: string; purpose: string; cardStatus: string; what: string; note: string | null; contact: string | null; status: string;
  at: string; reports: number; store: { id: string; name: string; city: string | null } | null; lastCity: string | null; replacement: string | null };

/** Open reports first (one row per card), then the last 20 handled. */
export async function lostReports(): Promise<LostRow[]> {
  const rows = (await db.execute(sql`select r.*, b.pass_label, b.purpose, b.status as card_status, nb.pass_label as replacement_label,
      (select count(*)::int from pass_lost_reports x where x.card_id = r.card_id and x.status = r.status) as reports,
      (select h.city_name from pass_holds h where h.card_id = r.card_id and h.city_name is not null order by h.seq desc limit 1) as last_city
    from pass_lost_reports r join nearest_card_batches b on b.id = r.card_id left join nearest_card_batches nb on nb.id = r.replacement_card_id
    where r.id in (select distinct on (card_id, status) id from pass_lost_reports order by card_id, status, created_at desc)
    order by (r.status = 'open') desc, r.created_at desc limit 60`)).rows as Record<string, unknown>[];
  return Promise.all(rows.map(async (r) => ({
    id: String(r.id), cardId: String(r.card_id), label: String(r.pass_label ?? "Card"), purpose: String(r.purpose), cardStatus: String(r.card_status), what: LOST_WHAT[(r.what as LostWhat)] ?? String(r.what),
    note: (r.note as string | null) ?? null, contact: (r.contact as string | null) ?? null, status: String(r.status), at: new Date(String(r.created_at)).toISOString(), reports: Number(r.reports ?? 1),
    store: await originalStore(String(r.card_id)), lastCity: (r.last_city as string | null) ?? null, replacement: (r.replacement_label as string | null) ?? null,
  })));
}

export async function openLostCount() {
  return Number(((await db.execute(sql`select count(distinct card_id)::int as n from pass_lost_reports where status = 'open'`)).rows[0] as { n: number } | undefined)?.n ?? 0);
}
export const lostWhere = (cardId: string) => and(eq(passLostReports.cardId, cardId), eq(passLostReports.status, "open"));
