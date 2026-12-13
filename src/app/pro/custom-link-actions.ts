"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, customOffers } from "@/db";
import { requirePro } from "@/lib/pro";
import { getSettings } from "@/lib/settings";
import { MAX_PRICE_CENTS } from "@/lib/pricing";
import { OFFER_LIMITS, offerBooking } from "@/lib/custom-offers";
import { partnerSides } from "@/lib/partner-booking";
import type { FormState } from "@/components/ActionForm";

const dollars = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? "").replace(/[$,\s]/g, "")) * 100);

/** Make a custom booking link: one service, just for one person (2026-12-12). */
export async function createCustomLink(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const sides = await partnerSides(user.id);
  // Partners choose a side; everyone else books in the student app. Partner-only pages have no student side.
  let side = String(form.get("side") ?? "student") === "partner" ? "partner" : "student";
  if (!sides.partner) side = "student";
  if (sides.partnerOnly) side = "partner";
  const name = String(form.get("name") ?? "").trim().slice(0, OFFER_LIMITS.nameMax);
  const about = String(form.get("about") ?? "").trim().slice(0, OFFER_LIMITS.aboutMax) || null;
  const forName = String(form.get("forName") ?? "").trim().slice(0, OFFER_LIMITS.forMax) || null;
  const proCents = dollars(form.get("price"));
  const duration = Math.round(Number(form.get("duration") ?? 0));
  const days = Number(form.get("days") ?? 7);
  if (name.length < 2) return { error: "Give the service a name." };
  if (!Number.isFinite(proCents) || proCents < OFFER_LIMITS.minCents || proCents > OFFER_LIMITS.maxProCents) return { error: "Enter your price — between $1 and $1,000." };
  if (!Number.isFinite(duration) || duration < OFFER_LIMITS.minMin || duration > OFFER_LIMITS.maxMin) return { error: "Enter how long it takes — between 15 minutes and 10 hours." };
  if (!(OFFER_LIMITS.days as readonly number[]).includes(days)) return { error: "Choose how long the link stays open." };
  const fee = Math.max(0, Number((await getSettings())["fees.service_fee_cents"] ?? 500));
  const price = proCents + fee;
  if (side === "student" && price > MAX_PRICE_CENTS) {
    return { error: `Student bookings can't be over $${MAX_PRICE_CENTS / 100} (your price + the $${fee / 100} booking fee). Lower the price${sides.partner ? ", or send it as a Partner page link" : ""}.` };
  }
  const token = randomBytes(16).toString("hex");
  await db.insert(customOffers).values({
    proId: user.id, token, side, name, about, forName, proPriceCents: proCents, serviceFeeCents: fee, priceCents: price,
    durationMin: duration, adultsOnly: form.get("adultsOnly") === "on", expiresAt: new Date(Date.now() + days * 86400000),
  });
  revalidatePath("/pro/custom-links");
  return { ok: `Link ready — copy it below and send it to ${forName ?? "your client"}.` };
}

/** Turn a link off. A link that's already booked stays with its booking (cancel the appointment itself instead). */
export async function cancelCustomLink(form: FormData) {
  const { user } = await requirePro();
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  if (await offerBooking(id)) return;
  await db.update(customOffers).set({ status: "cancelled" }).where(and(eq(customOffers.id, id), eq(customOffers.proId, user.id)));
  revalidatePath("/pro/custom-links");
}
