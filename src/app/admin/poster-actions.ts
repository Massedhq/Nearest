"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, nearestCardBatches, adminMembers, users } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { endOfMonth, CARD_LIMITS } from "@/lib/nearest-cards";
import { newCampaignNumber, validThruOrYear } from "@/lib/campaign-numbers";
import { POSTER_CODE } from "@/lib/placements";

/**
 * Poster discounts for Community placements (2026-12-01) — main owner only. One campaign per distributor at a time:
 * its OWN 16-digit number (made here, never the distributor's card number) + code 777, $ off and how many (= the most
 * students who can claim it). Separate inventory from the GRANTED cards. All logged.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const refresh = () => { revalidatePath("/admin/field", "layout"); revalidatePath("/outreach", "layout"); revalidatePath("/card"); revalidatePath("/cards"); };

export async function savePosterCampaign(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const id = s(form, "id", 40);
  const amountCents = Math.round(Number(s(form, "amount", 10)) * 100);
  const count = Math.round(Number(s(form, "count", 7)));
  const validThru = validThruOrYear(s(form, "validThru", 7), endOfMonth);
  if (!(amountCents >= CARD_LIMITS.discountMin && amountCents <= CARD_LIMITS.discountMax)) return { error: "A poster discount is $5 to $40 off." };
  if (!Number.isInteger(count) || count < 1 || count > 100000) return { error: "Enter how many discounts (the most students who can claim one)." };
  if (!validThru) return { error: "Enter Valid thru as a month (for example 2027-06)." };
  if (id) {
    const b = await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) });
    if (!b || b.purpose !== "poster") return { error: "Campaign not found." };
    if (count < b.claimed) return { error: `${b.claimed} students already claimed this — the number can't be lower than that.` };
    if (b.claimed > 0 && amountCents !== b.amountCents) return { error: "Students already claimed this discount, so the amount can't change. Turn it off and set up a new one." };
    await db.update(nearestCardBatches).set({ amountCents, count, validThru }).where(eq(nearestCardBatches.id, id));
    await logActivity({ actorUserId: a.user.id, action: "posters.campaign_edited", targetType: "card_batch", targetId: id, before: { amountCents: b.amountCents, count: b.count, validThru: b.validThru }, after: { amountCents, count, validThru } });
    refresh();
    return { ok: "Saved." };
  }
  const distributorId = s(form, "distributorId", 40);
  const isOwner = /^[0-9a-f-]{36}$/.test(distributorId) && await db.query.adminMembers.findFirst({ where: and(eq(adminMembers.userId, distributorId), eq(adminMembers.role, "OWNER")) });
  if (!isOwner) return { error: "Choose the distributor." };
  const open = await db.query.nearestCardBatches.findFirst({ where: and(eq(nearestCardBatches.purpose, "poster"), eq(nearestCardBatches.distributorId, distributorId), eq(nearestCardBatches.status, "active")) });
  if (open) return { error: "This distributor already has a poster discount that's on. Edit it, or turn it off first." };
  const who = await db.query.users.findFirst({ where: eq(users.id, distributorId), columns: { firstName: true } });
  const number = await newCampaignNumber();
  const [b] = await db.insert(nearestCardBatches).values({
    name: `Poster discount — ${who?.firstName ?? "Distributor"}`, kind: "discount", amountCents, count, validThru, status: "active",
    sharedNumber: number, sharedCode: POSTER_CODE, distributorId, draft: false, purpose: "poster", createdBy: a.user.id,
  }).returning();
  await logActivity({ actorUserId: a.user.id, action: "posters.campaign_created", targetType: "card_batch", targetId: b.id, after: { distributorId, number, code: POSTER_CODE, amountCents, count, validThru } });
  refresh();
  return { ok: `Poster discount set up: ${number.replace(/(\d{4})(?=\d)/g, "$1 ")}, code ${POSTER_CODE}.` };
}

export async function setPosterCampaignStatus(form: FormData) {
  const a = await requireMainOwner();
  const id = s(form, "id", 40), on = s(form, "on", 3) === "1";
  const b = /^[0-9a-f-]{36}$/.test(id) ? await db.query.nearestCardBatches.findFirst({ where: eq(nearestCardBatches.id, id) }) : null;
  if (!b || b.purpose !== "poster") return;
  if (on) {
    const other = await db.query.nearestCardBatches.findFirst({ where: and(eq(nearestCardBatches.purpose, "poster"), eq(nearestCardBatches.distributorId, b.distributorId!), eq(nearestCardBatches.status, "active")) });
    if (other && other.id !== b.id) return;
  }
  await db.update(nearestCardBatches).set({ status: on ? "active" : "off" }).where(eq(nearestCardBatches.id, id));
  await logActivity({ actorUserId: a.user.id, action: on ? "posters.campaign_on" : "posters.campaign_off", targetType: "card_batch", targetId: id, before: { status: b.status } });
  refresh();
}
