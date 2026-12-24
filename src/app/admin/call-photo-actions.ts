"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, modelCalls } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { callPhotos } from "@/lib/model-calls";
import { cleanFits } from "@/lib/photo-fit";
import type { FormState } from "@/components/ActionForm";

/** Admin fixes how a professional's Model Call photos sit on the card (2026-12-23, owner). Logged; the photos themselves never change. */
export async function adminSaveCallFit(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const callId = String(form.get("callId") ?? ""), proId = String(form.get("proId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(callId) || !/^[0-9a-f-]{36}$/.test(proId)) return { error: "That Model Call wasn't found." };
  const [c] = await db.select().from(modelCalls).where(and(eq(modelCalls.id, callId), eq(modelCalls.userId, proId))).limit(1);
  if (!c) return { error: "That Model Call wasn't found." };
  const fits = cleanFits(String(form.get("photoFit") ?? ""), callPhotos(c));
  await db.update(modelCalls).set({ photoFit: fits }).where(eq(modelCalls.id, callId));
  await logActivity({ actorUserId: user.id, action: "model_call.photo_fit_fixed", targetType: "model_call", targetId: callId, before: c.photoFit ?? null, after: fits });
  revalidatePath(`/admin/professionals/${proId}/call-photos`);
  return { ok: "Saved. The card shows the photos this way now." };
}
