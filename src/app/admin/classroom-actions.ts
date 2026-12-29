"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, classroomEnrollments } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { inbox } from "@/lib/inbox";
import { saveTerms, sendGuardianLink, getTerms, setCardShown, isKind } from "@/lib/classroom";

/* Admin → Nearest Classroom (main owner only, every action logged). */

const UUID = /^[0-9a-f-]{36}$/;
const back = (id: string, msg: string) => redirect(`/admin/classroom/${id}?msg=${encodeURIComponent(msg)}`);

export async function setEnrollmentStatus(form: FormData) {
  const { user } = await requireMainOwner();
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!UUID.test(id) || !["active", "paused", "removed"].includes(status)) redirect("/admin/classroom");
  const before = await db.query.classroomEnrollments.findFirst({ where: eq(classroomEnrollments.id, id) });
  if (!before) redirect("/admin/classroom");
  if (status === "active" && before.guardianEmail && !before.guardianSignedAt) back(id, "Still waiting for the parent or guardian to sign — it can't be made active yet.");
  const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
  await db.update(classroomEnrollments).set({ status, statusNote: note, updatedAt: new Date() }).where(eq(classroomEnrollments.id, id));
  await logActivity({ actorUserId: user.id, action: "classroom.status", targetType: "classroom_enrollment", targetId: id, before: before.status, after: { status, note } });
  revalidatePath("/admin/classroom");
  back(id, status === "active" ? "Enrollment is active." : status === "paused" ? "Enrollment paused." : "Removed from Nearest Classroom.");
}

export async function resendGuardianAdmin(form: FormData) {
  const { user } = await requireMainOwner();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) redirect("/admin/classroom");
  const r = await sendGuardianLink(id);
  await logActivity({ actorUserId: user.id, action: "classroom.guardian_resent", targetType: "classroom_enrollment", targetId: id, after: "error" in r ? { error: r.error } : { to: r.to } });
  back(id, "error" in r ? r.error ?? "Couldn't send it." : `Sent the parent/guardian link to ${r.to}.`);
}

/** Ask someone to read and sign the current Terms again (bell). Their next workshop registration also asks. */
export async function askToResign(form: FormData) {
  const { user } = await requireMainOwner();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) redirect("/admin/classroom");
  const e = await db.query.classroomEnrollments.findFirst({ where: eq(classroomEnrollments.id, id) });
  if (!e) redirect("/admin/classroom");
  await inbox(e.userId, { kind: "classroom", title: "Please sign the updated Nearest Classroom Terms", body: "Read and sign the current version to keep registering for workshops.", href: `/classroom/${e.kind}?resign=1` });
  await logActivity({ actorUserId: user.id, action: "classroom.asked_resign", targetType: "classroom_enrollment", targetId: id });
  back(id, "Asked them to sign the current Terms.");
}

/** Edit the Classroom Terms. Saving makes a new version; everyone enrolled signs it before their next workshop. */
export async function saveClassroomTerms(form: FormData) {
  const { user } = await requireMainOwner();
  const titles = form.getAll("title").map((x) => String(x).trim().slice(0, 160));
  const bodies = form.getAll("body").map((x) => String(x).replace(/\r\n/g, "\n").trim().slice(0, 8000));
  const sections = titles.map((t, i) => ({ title: t, body: bodies[i] ?? "" })).filter((x) => x.title && x.body);
  if (!sections.length) redirect(`/admin/classroom/terms?err=${encodeURIComponent("Keep at least one section.")}`);
  const cur = await getTerms();
  if (JSON.stringify(cur.sections) === JSON.stringify(sections)) redirect(`/admin/classroom/terms?msg=${encodeURIComponent("Nothing changed.")}`);
  const r = await saveTerms(sections, user.id);
  await logActivity({ actorUserId: user.id, action: "classroom.terms_saved", targetType: "classroom_terms", targetId: r.after, before: r.before, after: r.after });
  // Tell everyone active that there's a new version to sign.
  const rows = await db.select({ userId: classroomEnrollments.userId, kind: classroomEnrollments.kind }).from(classroomEnrollments).where(and(eq(classroomEnrollments.status, "active")));
  for (const x of rows) await inbox(x.userId, { kind: "classroom", title: "The Nearest Classroom Terms were updated", body: "Read and sign the new version before your next workshop.", href: `/classroom/${x.kind}?resign=1` }).catch(() => null);
  redirect(`/admin/classroom/terms?msg=${encodeURIComponent(`Saved as version ${r.after}. ${rows.length} enrolled member${rows.length === 1 ? "" : "s"} asked to sign it.`)}`);
}

/** Show / hide "Register for FREE Hands-On Training" (pro) or "Become a Nearest Model" (model) on the site. */
export async function setClassroomCard(form: FormData) {
  const { user } = await requireMainOwner();
  const kind = String(form.get("kind") ?? "");
  if (!isKind(kind)) redirect("/admin/classroom");
  const on = form.get("on") === "1";
  await setCardShown(kind, on, user.id);
  await logActivity({ actorUserId: user.id, action: "classroom.card_shown", targetType: "classroom_card", targetId: kind, after: on });
  revalidatePath("/browse");
  const name = kind === "pro" ? "Register for FREE Hands-On Training" : "Become a Nearest Model";
  redirect(`/admin/classroom?msg=${encodeURIComponent(on ? `${name} is showing on the site again.` : `${name} is hidden — it no longer shows anywhere. People already enrolled keep their enrollment.`)}`);
}
