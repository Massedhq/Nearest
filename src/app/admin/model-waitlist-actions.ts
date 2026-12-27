"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, modelWaitlist } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { sendEmail } from "@/lib/email";
import { abs } from "@/lib/public/site";
import { seriesById, classPath, titleFor, eligibilityOf } from "@/lib/class-series";

type FormState = { error?: string; ok?: string };

/** Main owner (2026-12-27): email the Model Waitlist a model call's link — non-students on a students-first class go on standby. */
export async function inviteModelWaitlist(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMainOwner();
  const s = await seriesById(String(form.get("seriesId") ?? ""));
  if (!s) return { error: "Pick a free class." };
  if (s.status !== "published") return { error: "Publish the class first." };
  const ids = form.getAll("pick").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const rows = await db.select().from(modelWaitlist).where(and(eq(modelWaitlist.status, "waiting"), ...(ids.length ? [inArray(modelWaitlist.id, ids)] : [])));
  if (!rows.length) return { error: "Nobody signed up to invite." };
  const title = titleFor(s, "student");
  const url = abs(classPath(s, "student"));
  let sent = 0;
  for (const r of rows) {
    try {
      await sendEmail({ to: r.email, subject: eligibilityOf(s) === "students" ? `Pick your date: ${title}` : `A model spot opened: ${title}`, eyebrow: "Nearest · Model sign-up", heading: `${r.name.split(" ")[0]}, a spot is open for you.`,
        lines: eligibilityOf(s) === "students"
          ? [`You can now pick your date to be a model for ${title}. It's complimentary — it's free.`, "Students get priority. You'll be on standby. You can get a guaranteed confirmed seat by bringing a student, or by having a student or hairstylist registered for the class."]
          : [`You're invited to be a model for ${title}. Spots go to whoever signs up first.`, "Create your free account (18+), pick your date and sign the waiver to lock in your spot."],
        button: { label: "Pick my date", url } });
      sent++;
    } catch (e) { console.error("waitlist invite", e); }
  }
  for (const r of rows) await db.update(modelWaitlist).set({ invitedAt: new Date(), invites: r.invites + 1 }).where(eq(modelWaitlist.id, r.id));
  await logActivity({ actorUserId: user.id, action: "free_class.waitlist_invited", targetType: "class_series", targetId: s.slug, after: { sent, picked: ids.length || "all" } });
  revalidatePath("/admin/free-classes");
  return { ok: `Invitation sent to ${sent} non-student ${sent === 1 ? "model" : "models"}.` };
}

/** Main owner: take someone off the waitlist (or put them back). */
export async function setWaitlistStatus(form: FormData) {
  const { user } = await requireMainOwner();
  const id = String(form.get("id") ?? "");
  const status = form.get("status") === "waiting" ? "waiting" : "removed";
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  await db.update(modelWaitlist).set({ status }).where(eq(modelWaitlist.id, id));
  await logActivity({ actorUserId: user.id, action: "free_class.waitlist_status", targetType: "model_waitlist", targetId: id, after: { status } });
  revalidatePath("/admin/free-classes");
}
