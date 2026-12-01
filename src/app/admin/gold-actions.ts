"use server";
import { revalidatePath } from "next/cache";
import { randomBytes, randomInt } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db, nearestCardBatches, passCampaigns } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { endOfMonth, CARD_LIMITS } from "@/lib/nearest-cards";
import { newCampaignNumber, validThruOrYear } from "@/lib/campaign-numbers";

/**
 * GRANTED GOLD (2026-12-01) — MAIN OWNER ONLY: every action re-checks requireMainOwner(), so other owners can't reach
 * it by URL or a direct request. Nothing goes live on its own: campaigns and cards start as drafts, and a card gives
 * rewards only while BOTH it and its campaign are Active. Stopped is final. Maxed out comes back only when the main
 * owner raises the limit and activates again. Every change is logged with before/after.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const refresh = () => { revalidatePath("/admin/gold", "layout"); revalidatePath("/card"); revalidatePath("/cards"); };
const int = (v: string) => (v === "" ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);

async function camp(id: string) { return ID.test(id) ? (await db.select().from(passCampaigns).where(eq(passCampaigns.id, id)).limit(1))[0] ?? null : null; }
async function card(id: string) {
  const b = ID.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  return b?.purpose === "gold" ? b : null;
}

export async function createGoldCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const name = s(form, "name", 80) || "GRANTED Gold";
  const totalCap = int(s(form, "totalCap", 7));
  const validThru = validThruOrYear(s(form, "validThru", 7), endOfMonth);
  if (Number.isNaN(totalCap) || (totalCap !== null && (totalCap < 1 || totalCap > 1000000))) return { error: "Total limit: a whole number, or leave it blank for no campaign total." };
  if (!validThru) return { error: "Enter Valid thru as a month (for example 2027-12)." };
  const [c] = await db.insert(passCampaigns).values({ name, totalCap, validThru, status: "draft", createdBy: a.user.id }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gold.campaign_created", targetType: "pass_campaign", targetId: c.id, after: { name, totalCap, validThru } });
  refresh();
  return { ok: "Gold campaign made (draft). Add cards, then activate when you're ready." };
}

export async function updateGoldCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const c = await camp(s(form, "id", 40));
  if (!c) return { error: "Campaign not found." };
  const totalCap = int(s(form, "totalCap", 7));
  const validThru = endOfMonth(s(form, "validThru", 7));
  if (Number.isNaN(totalCap) || (totalCap !== null && totalCap < 1)) return { error: "Total limit: a whole number, or blank for none." };
  if (totalCap !== null && totalCap < c.claimed) return { error: `${c.claimed} rewards were already given — the total can't be lower than that.` };
  if (!validThru) return { error: "Enter Valid thru as a month." };
  const name = s(form, "name", 80) || c.name;
  await db.update(passCampaigns).set({ name, totalCap, validThru }).where(eq(passCampaigns.id, c.id));
  await db.update(nearestCardBatches).set({ validThru }).where(eq(nearestCardBatches.passCampaignId, c.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.campaign_edited", targetType: "pass_campaign", targetId: c.id, before: { name: c.name, totalCap: c.totalCap, validThru: c.validThru }, after: { name, totalCap, validThru } });
  refresh();
  return { ok: "Saved. (Raising a maxed-out total doesn't restart it — tap Activate.)" };
}

/** Activate / Pause / Resume / Stop a campaign. Stopped is final; maxed out activates again only with room under the total. */
export async function setGoldCampaignStatus(form: FormData) {
  const a = await requireMainOwner();
  const c = await camp(s(form, "id", 40));
  const to = s(form, "to", 10);
  if (!c || !["active", "paused", "stopped"].includes(to) || c.status === "stopped") return;
  if (to === "active" && c.totalCap != null && c.claimed >= c.totalCap) return;
  if (to === "paused" && c.status !== "active") return;
  await db.update(passCampaigns).set({ status: to }).where(eq(passCampaigns.id, c.id));
  await logActivity({ actorUserId: a.user.id, action: `gold.campaign_${to}`, targetType: "pass_campaign", targetId: c.id, before: { status: c.status }, after: { status: to } });
  refresh();
}

async function pickCode(raw: string, number: string) {
  const code = raw.replace(/\D/g, "");
  if (code && !/^\d{4}$/.test(code)) return { error: "The security code is exactly 4 digits (for example 8888 or 7777)." } as const;
  if (code) return { code } as const;
  return { code: String(randomInt(1000, 10000)) } as const;
}

/** A new physical Gold card: its own number (made here), code, QR id and claim limit. Starts as a draft. */
export async function addGoldCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const c = await camp(s(form, "campaignId", 40));
  if (!c) return { error: "Campaign not found." };
  if (c.status === "stopped") return { error: "This campaign is stopped." };
  const count = int(s(form, "count", 7));
  if (count === null || Number.isNaN(count) || count < 1 || count > 100000) return { error: "Enter how many free-service rewards this card can give." };
  const n = Number((await db.execute(sql`select count(*)::int as n from nearest_card_batches where pass_campaign_id = ${c.id}`)).rows[0]?.n ?? 0) + 1;
  const label = s(form, "label", 40) || `Gold ${String(n).padStart(2, "0")}`;
  const number = await newCampaignNumber();
  const pc = await pickCode(s(form, "code", 6), number);
  if ("error" in pc) return { error: pc.error };
  const [b] = await db.insert(nearestCardBatches).values({
    name: `${c.name} — ${label}`, kind: "free", amountCents: CARD_LIMITS.freeMax, count, validThru: c.validThru, status: "active", draft: true,
    sharedNumber: number, sharedCode: pc.code, distributorId: a.user.id, purpose: "gold", passCampaignId: c.id, passLabel: label,
    passCode: randomBytes(6).toString("hex"), createdBy: a.user.id,
  }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gold.card_created", targetType: "card_batch", targetId: b.id, after: { label, number, code: pc.code, count, campaignId: c.id } });
  refresh();
  return { ok: `${label} made (draft) — ${number.replace(/(\d{4})(?=\d)/g, "$1 ")}, code ${pc.code}.` };
}

/** Change a card's limit (never below what it already gave) or name. Raising a maxed-out card doesn't restart it. */
export async function updateGoldCard(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  if (!b) return { error: "Card not found." };
  const count = int(s(form, "count", 7));
  if (count === null || Number.isNaN(count) || count < 1) return { error: "Enter the claim limit." };
  if (count < b.claimed) return { error: `${b.claimed} rewards were already given on this card — the limit can't be lower than that.` };
  const label = s(form, "label", 40) || b.passLabel;
  await db.update(nearestCardBatches).set({ count, passLabel: label }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.card_edited", targetType: "card_batch", targetId: b.id, before: { count: b.count, label: b.passLabel }, after: { count, label } });
  refresh();
  return { ok: b.status === "maxed" && count > b.claimed ? "Saved. It stays Maxed out until you tap Activate." : "Saved." };
}

export async function changeGoldCode(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  if (!b?.sharedNumber) return { error: "Card not found." };
  const pc = await pickCode(s(form, "code", 6), b.sharedNumber);
  if ("error" in pc) return { error: pc.error };
  if (pc.code === b.sharedCode) return { error: "That's already the code." };
  await db.update(nearestCardBatches).set({ sharedCode: pc.code }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gold.code_changed", targetType: "card_batch", targetId: b.id, before: { code: b.sharedCode }, after: { code: pc.code } });
  refresh();
  return { ok: `Security code is now ${pc.code}.` };
}

/** Activate (draft, paused or maxed-with-room) / Pause / Stop one card. Stopped is final. */
export async function setGoldCardStatus(form: FormData) {
  const a = await requireMainOwner();
  const b = await card(s(form, "id", 40));
  const to = s(form, "to", 10);
  if (!b || !["active", "paused", "stopped"].includes(to) || b.status === "stopped") return;
  if (to === "active" && b.claimed >= b.count) return;
  if (to === "paused" && (b.draft || b.status !== "active")) return;
  await db.update(nearestCardBatches).set(to === "active" ? { status: "active", draft: false } : { status: to }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: `gold.card_${to}`, targetType: "card_batch", targetId: b.id, before: { status: b.status, draft: b.draft }, after: { status: to } });
  refresh();
}
