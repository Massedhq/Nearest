"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, targetContacts } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { TARGET_STATUSES } from "@/lib/targets";
import { TARGET_GROUPS } from "@/lib/targets-data";

type FormState = { error?: string; ok?: string };

const clip = (v: FormDataEntryValue | null, n = 300) => { const s = String(v ?? "").trim().slice(0, n); return s || null; };
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const day = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

function fields(form: FormData) {
  return {
    org: clip(form.get("org"), 160), dept: clip(form.get("dept"), 160), address: clip(form.get("address")),
    phone: clip(form.get("phone"), 60), email: clip(form.get("email"), 160), person: clip(form.get("person"), 120),
    title: clip(form.get("title"), 400), source: clip(form.get("source"), 500),
  };
}

/** Status, follow-up day and notes on one organization (any owner or staff). */
export async function saveTargetProgress(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const row = isId(id) ? await db.query.targetContacts.findFirst({ where: eq(targetContacts.id, id) }) : null;
  if (!row) return { error: "That organization isn't on the list anymore." };
  const status = String(form.get("status") ?? "");
  if (!TARGET_STATUSES[status]) return { error: "Pick a status." };
  const after = { status, nextOn: day(form.get("nextOn")), notes: clip(form.get("notes"), 2000) };
  await db.update(targetContacts).set({ ...after, updatedBy: user.id, updatedAt: new Date() }).where(eq(targetContacts.id, id));
  await logActivity({ actorUserId: user.id, action: "targets.progress", targetType: "target_contact", targetId: id, before: { status: row.status, nextOn: row.nextOn, notes: row.notes }, after });
  revalidatePath("/admin/targets");
  return { ok: "Saved." };
}

/** Fix the contact details (a new director, a better phone number…). */
export async function editTarget(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const row = isId(id) ? await db.query.targetContacts.findFirst({ where: eq(targetContacts.id, id) }) : null;
  if (!row) return { error: "That organization isn't on the list anymore." };
  const f = fields(form);
  if (!f.org) return { error: "The organization needs a name." };
  await db.update(targetContacts).set({ ...f, org: f.org, updatedBy: user.id, updatedAt: new Date() }).where(eq(targetContacts.id, id));
  await logActivity({ actorUserId: user.id, action: "targets.edited", targetType: "target_contact", targetId: id, before: { org: row.org, dept: row.dept, address: row.address, phone: row.phone, email: row.email, person: row.person, title: row.title, source: row.source }, after: f });
  revalidatePath("/admin/targets");
  return { ok: "Contact details saved." };
}

export async function addTarget(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const grp = String(form.get("grp") ?? "");
  if (!(TARGET_GROUPS as readonly string[]).includes(grp)) return { error: "Pick a group." };
  const f = fields(form);
  if (!f.org) return { error: "Type the organization's name." };
  if (!f.phone && !f.email && !f.address) return { error: "Add at least a phone, email or address." };
  const [row] = await db.insert(targetContacts).values({ grp, ...f, org: f.org, addedBy: user.id, updatedBy: user.id }).returning({ id: targetContacts.id });
  await logActivity({ actorUserId: user.id, action: "targets.added", targetType: "target_contact", targetId: row.id, after: { grp, ...f } });
  revalidatePath("/admin/targets");
  return { ok: `${f.org} is on the Target List.` };
}

/** Hide a row (kept, so the built-in list never brings it back). "restore" puts it back as Not contacted. */
export async function removeTarget(form: FormData) {
  const { user } = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const restore = form.get("restore") === "1";
  const row = isId(id) ? await db.query.targetContacts.findFirst({ where: eq(targetContacts.id, id) }) : null;
  if (!row) return;
  const status = restore ? "new" : "removed";
  await db.update(targetContacts).set({ status, updatedBy: user.id, updatedAt: new Date() }).where(eq(targetContacts.id, id));
  await logActivity({ actorUserId: user.id, action: restore ? "targets.restored" : "targets.removed", targetType: "target_contact", targetId: id, before: { status: row.status }, after: { status } });
  revalidatePath("/admin/targets");
}
