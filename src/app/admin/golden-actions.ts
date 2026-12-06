"use server";
import { revalidatePath } from "next/cache";
import { randomInt } from "crypto";
import { eq } from "drizzle-orm";
import { db, goldenCards } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { goldenLabel, goldenProblem } from "@/lib/golden";

/**
 * GRANTED Golden Cards (2026-12-05) — MAIN OWNER ONLY. The owner sets each of the 25 cards' value while it's unclaimed,
 * turns a card off/on, and can make a new code for an unclaimed card. Every change is logged with before/after.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 40) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const refresh = () => { revalidatePath("/admin/golden"); revalidatePath("/live"); revalidatePath("/cards"); };
async function one(id: string) { return ID.test(id) ? (await db.query.goldenCards.findFirst({ where: eq(goldenCards.id, id) })) ?? null : null; }

export async function saveGoldenValue(_: FormState, form: FormData): Promise<FormState> {
  const a = await requireMainOwner();
  const g = await one(s(form, "id"));
  if (!g) return { error: "Card not found." };
  if (g.status === "claimed") return { error: "This card was already claimed — its value is on the student's account and can't change." };
  const perk = s(form, "perk") === "percent_off" ? "percent_off" : "free_services";
  const forever = perk === "percent_off" && s(form, "length") === "forever";
  const v = { perk, freeCount: Number(s(form, "freeCount") || 1), percent: Number(s(form, "percent") || 0), months: forever ? null : Number(s(form, "months") || 0) || null };
  const problem = goldenProblem(v);
  if (problem) return { error: problem };
  const after = { perk, freeCount: perk === "free_services" ? v.freeCount : g.freeCount, percentBp: perk === "percent_off" ? Math.round(v.percent * 100) : g.percentBp, months: v.months, note: s(form, "note", 300) || null };
  await db.update(goldenCards).set({ ...after, updatedBy: a.user.id }).where(eq(goldenCards.id, g.id));
  await logActivity({ actorUserId: a.user.id, action: "golden.value_set", targetType: "golden_card", targetId: g.id, before: { perk: g.perk, freeCount: g.freeCount, percentBp: g.percentBp, months: g.months }, after });
  refresh();
  return { ok: `${goldenLabel(g.seq)} saved.` };
}

/** Turn an unclaimed card off (it can't be claimed) or back on. */
export async function setGoldenOn(form: FormData) {
  const a = await requireMainOwner();
  const g = await one(s(form, "id"));
  if (!g || g.status === "claimed") return;
  const status = s(form, "to") === "off" ? "off" : "unclaimed";
  await db.update(goldenCards).set({ status, updatedBy: a.user.id }).where(eq(goldenCards.id, g.id));
  await logActivity({ actorUserId: a.user.id, action: "golden.status", targetType: "golden_card", targetId: g.id, before: { status: g.status }, after: { status } });
  refresh();
}

/** A new 4-digit code for an unclaimed card (for example before printing, or if the code was seen). */
export async function newGoldenCode(form: FormData) {
  const a = await requireMainOwner();
  const g = await one(s(form, "id"));
  if (!g || g.status === "claimed") return;
  let code = String(randomInt(1000, 10000));
  while (code === g.code) code = String(randomInt(1000, 10000));
  await db.update(goldenCards).set({ code, failedAttempts: 0, updatedBy: a.user.id }).where(eq(goldenCards.id, g.id));
  await logActivity({ actorUserId: a.user.id, action: "golden.code_changed", targetType: "golden_card", targetId: g.id, before: { code: "(hidden)" }, after: { code: "(hidden)" } });
  refresh();
}
