"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, nearestCardBatches, giftLinks } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { endOfMonth, CARD_LIMITS } from "@/lib/nearest-cards";
import { newCampaignNumber, validThruOrYear } from "@/lib/campaign-numbers";

/**
 * NEAREST GRANTED — Parent Gift Referral (2026-12-01). Main owner ONLY: every action re-checks requireMainOwner(), so
 * other owners can't reach it by URL or a direct request. The campaign gets its own 16-digit number (made here, never a
 * distributor's) and a 4-digit code the main owner picks or generates. Every change is logged (before/after).
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const refresh = () => { revalidatePath("/admin/gift", "layout"); revalidatePath("/card"); revalidatePath("/cards"); };

async function gift(id: string) {
  const b = ID.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  return b?.purpose === "gift" ? b : null;
}

/** The code typed, or a random one when "Make one for me" was picked. Never one already used on this number. */
async function pickCode(raw: string, number: string, exceptId?: string) {
  const code = raw.replace(/\D/g, "");
  if (code && !/^\d{4}$/.test(code)) return { error: "The security code is exactly 4 digits (for example 8888 or 7777)." } as const;
  const taken = async (c: string) => (await db.execute(sql`select 1 from nearest_card_batches where shared_number = ${number} and shared_code = ${c} ${exceptId ? sql`and id <> ${exceptId}` : sql``} limit 1`)).rows.length > 0;
  if (code) return (await taken(code)) ? { error: "That code is already used on this number." } as const : { code } as const;
  const { randomInt } = await import("crypto");
  for (let i = 0; i < 30; i++) { const c = String(randomInt(1000, 10000)); if (!(await taken(c))) return { code: c } as const; }
  return { error: "Couldn't make a code — type one." } as const;
}

export async function createGiftCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const name = s(form, "name", 80) || "NEAREST GRANTED — Parent Gift Referral";
  const count = Math.round(Number(s(form, "count", 7)));
  const validThru = validThruOrYear(s(form, "validThru", 7), endOfMonth);
  if (!Number.isInteger(count) || count < 1 || count > 100000) return { error: "Enter how many free-service gifts this campaign can give (the most students who can claim one)." };
  if (!validThru) return { error: "Enter Valid thru as a month (for example 2027-12)." };
  const number = await newCampaignNumber();
  const c = await pickCode(s(form, "code", 6), number);
  if ("error" in c) return { error: c.error };
  const [b] = await db.insert(nearestCardBatches).values({
    name, kind: "free", amountCents: CARD_LIMITS.freeMax, count, validThru, status: "active", sharedNumber: number, sharedCode: c.code,
    distributorId: a.user.id, draft: true, purpose: "gift", createdBy: a.user.id,
  }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gift.campaign_created", targetType: "card_batch", targetId: b.id, after: { name, number, code: c.code, count, validThru } });
  refresh();
  return { ok: "Campaign made. Add a QR link, check everything, then turn it on." };
}

export async function updateGiftCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await gift(s(form, "id", 40));
  if (!b) return { error: "Campaign not found." };
  const count = Math.round(Number(s(form, "count", 7)));
  const validThru = endOfMonth(s(form, "validThru", 7));
  const name = s(form, "name", 80) || b.name;
  if (!Number.isInteger(count) || count < 1 || count > 100000) return { error: "Enter how many free-service gifts." };
  if (count < b.claimed) return { error: `${b.claimed} students already claimed a gift — the number can't be lower than that.` };
  if (!validThru) return { error: "Enter Valid thru as a month (for example 2027-12)." };
  await db.update(nearestCardBatches).set({ name, count, validThru }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gift.campaign_edited", targetType: "card_batch", targetId: b.id, before: { name: b.name, count: b.count, validThru: b.validThru }, after: { name, count, validThru } });
  refresh();
  return { ok: "Saved." };
}

/** Change the 4-digit code. Students who already claimed keep their voucher; the old code stops working for new entries. */
export async function changeGiftCode(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await gift(s(form, "id", 40));
  if (!b?.sharedNumber) return { error: "Campaign not found." };
  const c = await pickCode(s(form, "code", 6), b.sharedNumber, b.id);
  if ("error" in c) return { error: c.error };
  if (c.code === b.sharedCode) return { error: "That's already the code." };
  await db.update(nearestCardBatches).set({ sharedCode: c.code }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: "gift.code_changed", targetType: "card_batch", targetId: b.id, before: { code: b.sharedCode }, after: { code: c.code } });
  refresh();
  return { ok: `Security code is now ${c.code}.` };
}

/** On (published) / Off. Turning on needs at least one QR link. */
export async function setGiftStatus(form: FormData) {
  const a = await requireMainOwner();
  const b = await gift(s(form, "id", 40));
  if (!b) return;
  const on = s(form, "on", 2) === "1";
  if (on && !(await db.select({ id: giftLinks.id }).from(giftLinks).where(eq(giftLinks.batchId, b.id)).limit(1)).length) return;
  if (on) {
    // One gift campaign on at a time keeps the QR → campaign rule simple.
    await db.update(nearestCardBatches).set({ status: "off" }).where(and(eq(nearestCardBatches.purpose, "gift"), ne(nearestCardBatches.id, b.id), eq(nearestCardBatches.status, "active"), eq(nearestCardBatches.draft, false)));
  }
  await db.update(nearestCardBatches).set(on ? { status: "active", draft: false } : { status: "off" }).where(eq(nearestCardBatches.id, b.id));
  await logActivity({ actorUserId: a.user.id, action: on ? "gift.campaign_on" : "gift.campaign_off", targetType: "card_batch", targetId: b.id, before: { status: b.status, draft: b.draft } });
  refresh();
}

/** A QR link for one card run (its own scans and votes). The code is random — never the number or security code. */
export async function addGiftLink(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const b = await gift(s(form, "id", 40));
  if (!b) return { error: "Campaign not found." };
  const label = s(form, "label", 60);
  if (!label) return { error: "Name this card run (for example First print — December)." };
  const [l] = await db.insert(giftLinks).values({ batchId: b.id, label, code: randomBytes(5).toString("hex"), createdBy: a.user.id }).returning();
  await logActivity({ actorUserId: a.user.id, action: "gift.link_added", targetType: "gift_link", targetId: l.id, after: { label, batchId: b.id } });
  refresh();
  return { ok: `QR link “${label}” added.` };
}

export async function setGiftLinkActive(form: FormData) {
  const a = await requireMainOwner();
  const id = s(form, "id", 40), on = s(form, "on", 2) === "1";
  if (!ID.test(id)) return;
  await db.update(giftLinks).set({ active: on }).where(eq(giftLinks.id, id));
  await logActivity({ actorUserId: a.user.id, action: on ? "gift.link_on" : "gift.link_off", targetType: "gift_link", targetId: id });
  refresh();
}

/** How many printed cards of this run were handed to parents (recorded by hand). */
export async function saveCardsGiven(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const id = s(form, "id", 40), n = Math.round(Number(s(form, "given", 7)));
  if (!ID.test(id) || !Number.isInteger(n) || n < 0 || n > 1000000) return { error: "Enter how many cards you've handed out." };
  const before = (await db.select().from(giftLinks).where(eq(giftLinks.id, id)).limit(1))[0];
  if (!before) return { error: "Link not found." };
  await db.update(giftLinks).set({ cardsGiven: n }).where(eq(giftLinks.id, id));
  await logActivity({ actorUserId: a.user.id, action: "gift.cards_given", targetType: "gift_link", targetId: id, before: { cardsGiven: before.cardsGiven }, after: { cardsGiven: n } });
  refresh();
  return { ok: "Saved." };
}
