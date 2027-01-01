"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, users, studentProfiles } from "@/db";
import { requirePro } from "@/lib/pro";
import { logActivity } from "@/lib/log";

/**
 * One login, two sides (2026-12-31, owner): a professional who is also a student adds a Student side to the SAME login,
 * then goes through the normal student verification (school, school email or ID + live selfie, parent approval under 18).
 */
export async function addStudentSide(form: FormData) {
  const { user, viewer } = await requirePro({ self: true });
  if (viewer.admin) redirect("/home"); // owners already browse and book as customers
  if (form.get("confirm") !== "on") redirect("/pro/student-side?err=confirm");
  if (!user.alsoStudentAt) {
    await db.update(users).set({ alsoStudentAt: new Date() }).where(eq(users.id, user.id));
    await db.insert(studentProfiles).values({ userId: user.id }).onConflictDoNothing();
    await logActivity({ actorUserId: user.id, action: "account.student_side_added", targetType: "user", targetId: user.id });
  }
  redirect("/verify");
}
