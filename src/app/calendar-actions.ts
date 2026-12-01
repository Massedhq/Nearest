"use server";
import { revalidatePath } from "next/cache";
import { fieldActor } from "@/lib/team";
import { saveOwnerHours, type Hours } from "@/lib/owner-calendar";
import { logActivity } from "@/lib/log";

type FormState = { ok?: string; error?: string };

/**
 * An owner sets her working hours (Field team → My calendar, 2026-11-30). Weekends are always off and Monday never
 * starts before 10 AM — cleanHours enforces both. Assistants can't change it.
 */
export async function saveMyHours(_: FormState, form: FormData): Promise<FormState> {
  const a = await fieldActor();
  if (!a || a.assistant) return { error: "Only the owner can change her hours." };
  const hours: Hours = {};
  for (const d of [1, 2, 3, 4, 5]) {
    if (form.get(`off${d}`) === "on") { hours[d] = null; continue; }
    const start = String(form.get(`start${d}`) ?? ""), end = String(form.get(`end${d}`) ?? "");
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) return { error: "Each workday needs a start and an end time, and the end must be after the start." };
    hours[d] = { start, end };
  }
  const saved = await saveOwnerHours(a.user.id, hours);
  await logActivity({ actorUserId: a.user.id, action: "field.owner_hours", targetType: "user", targetId: a.user.id, after: saved });
  revalidatePath("/admin/field/calendar"); revalidatePath("/outreach/calendar");
  return { ok: "Hours saved. Mondays never start before 10 AM, and weekends stay off." };
}
