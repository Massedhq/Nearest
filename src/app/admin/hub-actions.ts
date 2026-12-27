"use server";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, hubEmployees, hubSessions } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { newHubCode, decryptCode, endHubSessions } from "@/lib/hub/auth";
import { SITE_URL } from "@/lib/public/site";

/* Counselors Outreach Corner — Hub employees (owners/staff): add, give and resend the access number, pause, delete. */

type S = { error?: string; ok?: string };
const t = (f: FormData, k: string, max = 120) => String(f.get(k) ?? "").trim().slice(0, max);
const signInText = (first: string, no: string, code: string) =>
  `Hi ${first}, here's your Nearest Hub sign-in.\nOpen ${SITE_URL}/hub on your phone, type your access number and tap Open the Hub. Then tap Save to my phone so it's on your home screen like an app.\nEmployee: ${no}\nAccess number: ${code}\nPlease don't share it.`;

export async function createHubEmployee(_: S, form: FormData): Promise<S> {
  const { user } = await requireAdmin();
  const first = t(form, "first"); const last = t(form, "last");
  if (!first) return { error: "Type the employee's first name." };
  const email = t(form, "email", 160).toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email doesn't look right." };
  const [{ n }] = (await db.execute<{ n: number }>(sql`select coalesce(max(substring(employee_no from 2)::int), 0)::int n from hub_employees where employee_no ~ '^H[0-9]+$'`)).rows;
  const no = `H${String(Number(n) + 1).padStart(2, "0")}`;
  const c = await newHubCode();
  const [row] = await db.insert(hubEmployees).values({ employeeNo: no, firstName: first, lastName: last, email, phone: t(form, "phone", 40) || null, notes: t(form, "notes", 1000) || null, codeHash: c.codeHash, codeEnc: c.codeEnc, codeIssuedAt: new Date(), createdBy: user.id }).returning();
  await logActivity({ actorUserId: user.id, action: "hub.employee_added", targetType: "hub_employee", targetId: row.id, after: { no, first, last, email } });
  revalidatePath("/admin/hub/employees");
  return { ok: `${first} is ${no}. Access number: ${c.code}\n\n${signInText(first, no, c.code)}` };
}

export async function showHubCode(_: S, form: FormData): Promise<S> {
  const { user } = await requireAdmin();
  const e = await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.id, t(form, "id")) });
  if (!e) return { error: "That employee isn't in the Hub anymore." };
  const code = decryptCode(e.codeEnc);
  if (!code) return { error: "This number can't be shown. Tap New access number to give them a new one." };
  await logActivity({ actorUserId: user.id, action: "hub.code_viewed", targetType: "hub_employee", targetId: e.id });
  return { ok: signInText(e.firstName, e.employeeNo, code) };
}

export async function resetHubCode(_: S, form: FormData): Promise<S> {
  const { user } = await requireAdmin();
  const e = await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.id, t(form, "id")) });
  if (!e) return { error: "That employee isn't in the Hub anymore." };
  const c = await newHubCode();
  await db.update(hubEmployees).set({ codeHash: c.codeHash, codeEnc: c.codeEnc, codeIssuedAt: new Date() }).where(eq(hubEmployees.id, e.id));
  await endHubSessions(e.id, "new number");
  await logActivity({ actorUserId: user.id, action: "hub.code_reset", targetType: "hub_employee", targetId: e.id });
  revalidatePath("/admin/hub/employees");
  return { ok: `New access number for ${e.firstName}: ${c.code} — the old one stopped working and they were signed out.\n\n${signInText(e.firstName, e.employeeNo, c.code)}` };
}

export async function setHubEmployeeStatus(form: FormData) {
  const { user } = await requireAdmin();
  const id = t(form, "id"); const to = t(form, "to");
  if (!["active", "paused"].includes(to)) return;
  await db.update(hubEmployees).set({ status: to }).where(eq(hubEmployees.id, id));
  if (to !== "active") await endHubSessions(id, "paused");
  await logActivity({ actorUserId: user.id, action: `hub.employee_${to}`, targetType: "hub_employee", targetId: id });
  revalidatePath("/admin/hub/employees");
}

export async function updateHubEmployee(_: S, form: FormData): Promise<S> {
  const { user } = await requireAdmin();
  const id = t(form, "id");
  const first = t(form, "first");
  if (!first) return { error: "Type the first name." };
  const email = t(form, "email", 160).toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email doesn't look right." };
  const after = { firstName: first, lastName: t(form, "last"), email, phone: t(form, "phone", 40) || null, notes: t(form, "notes", 1000) || null };
  await db.update(hubEmployees).set(after).where(eq(hubEmployees.id, id));
  await logActivity({ actorUserId: user.id, action: "hub.employee_updated", targetType: "hub_employee", targetId: id, after });
  revalidatePath("/admin/hub/employees");
  return { ok: "Saved." };
}

/** Close an employee's Hub account for good. The schools and people they added stay. */
export async function deleteHubEmployee(form: FormData) {
  const { user } = await requireAdmin();
  const id = t(form, "id");
  const e = await db.query.hubEmployees.findFirst({ where: eq(hubEmployees.id, id) });
  if (!e) return;
  await db.batch([db.delete(hubSessions).where(eq(hubSessions.employeeId, id)), db.delete(hubEmployees).where(eq(hubEmployees.id, id))]);
  await logActivity({ actorUserId: user.id, action: "hub.employee_deleted", targetType: "hub_employee", targetId: id, before: { no: e.employeeNo, first: e.firstName, last: e.lastName, email: e.email } });
  revalidatePath("/admin/hub/employees");
}
