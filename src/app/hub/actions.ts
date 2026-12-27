"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db, hubSchools, hubContacts, hubNotes, hubSuggestions } from "@/db";
import { hubSignIn, hubSignOut } from "@/lib/hub/auth";
import { hubActor, recomputeReady, findDuplicate, log, SCHOOL_KINDS, DAYS, INTEREST, type HubActor } from "@/lib/hub/data";
import { US_STATES } from "@/lib/markets";

/* Counselors Outreach Corner (Nearest Hub) — every action re-checks who is working: a signed-in Hub employee or an
 * owner/staff member. Everyone on the team can add, fix and remove; every change is in the activity log. */

type S = { error?: string; ok?: string };
const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const base = (a: HubActor) => (a.kind === "owner" ? "/admin/hub" : "/hub");
const refresh = () => { revalidatePath("/hub", "layout"); revalidatePath("/admin/hub", "layout"); };

export async function signIn(_: S, form: FormData): Promise<S> {
  const r = await hubSignIn(String(form.get("code") ?? ""));
  if (r.error) return r;
  redirect("/hub");
}
export async function signOut() { await hubSignOut(); redirect("/hub"); }

function schoolFields(form: FormData) {
  const kind = t(form, "kind");
  const state = t(form, "state").toUpperCase() || "TX";
  let website = t(form, "website", 300);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  return {
    kind: SCHOOL_KINDS.some((k) => k.id === kind) ? kind : "high_school",
    name: t(form, "name", 160), district: t(form, "district", 160) || null, street: t(form, "street", 200) || null,
    city: t(form, "city", 80) || null, state: US_STATES.some(([code]) => code === state) ? state : "TX",
    zip: t(form, "zip", 10).replace(/[^\d-]/g, "") || null, phone: t(form, "phone", 40) || null, website: website || null,
  };
}

function contactFields(form: FormData, prefix = "") {
  const g = (k: string, max?: number) => t(form, prefix + k, max);
  const days = DAYS.filter((d) => form.getAll(prefix + "days").map(String).includes(d));
  const time = (k: string) => { const v = g(k, 5); return /^\d{2}:\d{2}$/.test(v) ? v : null; };
  const interest = g("interest");
  return {
    name: g("cname", 120) || null, title: g("title", 120) || null, phone: g("cphone", 40) || null, phoneExt: g("ext", 12) || null,
    email: g("email", 160).toLowerCase() || null, days: [...days], hoursFrom: time("from"), hoursTo: time("to"),
    bestTime: g("best", 200) || null, interest: INTEREST.some((i) => i.id === interest) ? interest : "unknown", notes: g("cnotes", 2000) || null,
  };
}
const contactProblem = (c: ReturnType<typeof contactFields>) => {
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return "That email doesn't look right.";
  if (c.hoursFrom && c.hoursTo && c.hoursFrom >= c.hoursTo) return "Office hours: the end time has to be after the start time.";
  return null;
};
const hasAny = (c: ReturnType<typeof contactFields>) => Boolean(c.name || c.title || c.phone || c.email || c.days.length || c.hoursFrom || c.notes);

/** Add a school (with its first counselor, if typed) — or update the school's own details. */
export async function saveSchool(_: S, form: FormData): Promise<S> {
  const a = await hubActor();
  if (!a) return { error: "You were signed out. Sign in again — nothing was saved." };
  const id = t(form, "id");
  const f = schoolFields(form);
  if (!f.name) return { error: "Type the school's name." };
  if (!f.city) return { error: "Type the city the school is in." };
  const dup = await findDuplicate(f.name, f.city, id || undefined);
  if (dup) return { error: `${dup.name} in ${f.city} is already in the Hub. Open it from the list and add to it there.` };
  if (id) {
    const [row] = await db.update(hubSchools).set({ ...f, updatedByName: a.name, updatedAt: new Date() }).where(eq(hubSchools.id, id)).returning();
    if (!row) return { error: "That school isn't in the Hub anymore." };
    await log(a, "school_updated", "hub_school", id, f);
    refresh();
    return { ok: "School details saved." };
  }
  const c = contactFields(form);
  const why = hasAny(c) ? contactProblem(c) : null;
  if (why) return { error: why };
  const [row] = await db.insert(hubSchools).values({ ...f, addedByEmployee: a.kind === "employee" ? a.id : null, addedByAdmin: a.adminUserId, addedByName: a.name, updatedByName: a.name }).returning();
  if (hasAny(c)) await db.insert(hubContacts).values({ ...c, schoolId: row.id, position: 1, updatedByName: a.name });
  await log(a, "school_added", "hub_school", row.id, f);
  await recomputeReady(row.id);
  refresh();
  redirect(`${base(a)}/school/${row.id}?saved=added`);
}

export async function deleteSchool(form: FormData) {
  const a = await hubActor();
  if (!a) redirect("/hub");
  const id = t(form, "id");
  const s = await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, id) });
  if (s) {
    await db.batch([db.delete(hubContacts).where(eq(hubContacts.schoolId, id)), db.delete(hubNotes).where(eq(hubNotes.schoolId, id)), db.delete(hubSchools).where(eq(hubSchools.id, id))]);
    await log(a, "school_deleted", "hub_school", id, { name: s.name, city: s.city });
  }
  refresh();
  redirect(`${base(a)}?deleted=${encodeURIComponent(s?.name ?? "School")}`);
}

/** Not interested ↔ back to working on it. */
export async function setSchoolInterest(form: FormData) {
  const a = await hubActor();
  if (!a) redirect("/hub");
  const id = t(form, "id");
  const off = t(form, "to") === "not_interested";
  await db.update(hubSchools).set({ status: off ? "not_interested" : "collecting", updatedByName: a.name, updatedAt: new Date() }).where(eq(hubSchools.id, id));
  if (!off) await recomputeReady(id);
  await log(a, off ? "school_not_interested" : "school_reopened", "hub_school", id);
  refresh();
  redirect(`${base(a)}/school/${id}`);
}

/** Add a person (main counselor, a second point of contact, anyone else) or fix one. */
export async function saveContact(_: S, form: FormData): Promise<S> {
  const a = await hubActor();
  if (!a) return { error: "You were signed out. Sign in again — nothing was saved." };
  const schoolId = t(form, "schoolId");
  const id = t(form, "contactId");
  const s = await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, schoolId) });
  if (!s) return { error: "That school isn't in the Hub anymore." };
  const c = contactFields(form);
  if (!hasAny(c)) return { error: "Type at least the person's name, phone or email." };
  const why = contactProblem(c);
  if (why) return { error: why };
  if (id) {
    const [row] = await db.update(hubContacts).set({ ...c, updatedByName: a.name, updatedAt: new Date() }).where(and(eq(hubContacts.id, id), eq(hubContacts.schoolId, schoolId))).returning();
    if (!row) return { error: "That person isn't on this school anymore." };
    await log(a, "contact_updated", "hub_contact", id, { school: s.name, name: c.name });
  } else {
    const [{ n }] = (await db.execute<{ n: number }>(sql`select coalesce(max(position), 0)::int n from hub_contacts where school_id = ${schoolId}::uuid`)).rows;
    const [row] = await db.insert(hubContacts).values({ ...c, schoolId, position: Number(n) + 1, updatedByName: a.name }).returning();
    await log(a, "contact_added", "hub_contact", row.id, { school: s.name, name: c.name });
  }
  await db.update(hubSchools).set({ updatedByName: a.name, updatedAt: new Date() }).where(eq(hubSchools.id, schoolId));
  const before = s.status;
  await recomputeReady(schoolId);
  const after = (await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, schoolId), columns: { status: true } }))?.status;
  refresh();
  if (!id) redirect(`${base(a)}/school/${schoolId}?saved=${after === "ready" && before !== "ready" ? "ready" : "person"}`);
  return { ok: after === "ready" && before !== "ready" ? `Saved — ${s.name} is now ready to contact.` : "Saved." };
}

export async function deleteContact(form: FormData) {
  const a = await hubActor();
  if (!a) redirect("/hub");
  const id = t(form, "contactId"); const schoolId = t(form, "schoolId");
  const [row] = await db.delete(hubContacts).where(and(eq(hubContacts.id, id), eq(hubContacts.schoolId, schoolId))).returning();
  if (row) { await log(a, "contact_deleted", "hub_contact", id, { name: row.name, email: row.email }); await recomputeReady(schoolId); }
  refresh();
  redirect(`${base(a)}/school/${schoolId}?saved=removed`);
}

/** Move a person up (e.g. make the second contact the main one). */
export async function moveContactUp(form: FormData) {
  const a = await hubActor();
  if (!a) redirect("/hub");
  const id = t(form, "contactId"); const schoolId = t(form, "schoolId");
  const cs = await db.select({ id: hubContacts.id }).from(hubContacts).where(eq(hubContacts.schoolId, schoolId)).orderBy(hubContacts.position, hubContacts.createdAt);
  const i = cs.findIndex((c) => c.id === id);
  if (i > 0) {
    const order = cs.map((c) => c.id); [order[i - 1], order[i]] = [order[i], order[i - 1]];
    for (const [n, cid] of order.entries()) await db.update(hubContacts).set({ position: n + 1 }).where(eq(hubContacts.id, cid));
    await log(a, "contact_moved", "hub_contact", id);
  }
  refresh();
  redirect(`${base(a)}/school/${schoolId}`);
}

export async function addNote(_: S, form: FormData): Promise<S> {
  const a = await hubActor();
  if (!a) return { error: "You were signed out. Sign in again — nothing was saved." };
  const schoolId = t(form, "schoolId");
  const body = t(form, "body", 3000);
  if (!body) return { error: "Type the note first." };
  if (!(await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, schoolId), columns: { id: true } }))) return { error: "That school isn't in the Hub anymore." };
  const [row] = await db.insert(hubNotes).values({ schoolId, body, authorName: a.name, authorEmployee: a.kind === "employee" ? a.id : null, authorAdmin: a.adminUserId }).returning();
  await db.update(hubSchools).set({ updatedByName: a.name, updatedAt: new Date() }).where(eq(hubSchools.id, schoolId));
  await log(a, "note_added", "hub_note", row.id);
  refresh();
  redirect(`${base(a)}/school/${schoolId}?saved=note#notes`);
}

export async function deleteNote(form: FormData) {
  const a = await hubActor();
  if (!a) redirect("/hub");
  const id = t(form, "noteId"); const schoolId = t(form, "schoolId");
  const [row] = await db.delete(hubNotes).where(and(eq(hubNotes.id, id), eq(hubNotes.schoolId, schoolId))).returning();
  if (row) await log(a, "note_deleted", "hub_note", id, { body: row.body.slice(0, 200) });
  refresh();
  redirect(`${base(a)}/school/${schoolId}#notes`);
}

/* ── Suggestion box ── */
export async function addSuggestion(_: S, form: FormData): Promise<S> {
  const a = await hubActor();
  if (!a) return { error: "You were signed out. Sign in again — nothing was saved." };
  const body = t(form, "body", 2000);
  if (body.length < 3) return { error: "Type your idea first." };
  const [row] = await db.insert(hubSuggestions).values({ body, fromName: a.name, fromKind: a.kind }).returning();
  if (a.kind === "employee") {
    const { notifyAdmins } = await import("@/lib/outreach");
    await notifyAdmins({ kind: "hub_suggestion", title: "New idea in the Counselors Outreach Corner", body: `${a.name}: ${body.slice(0, 140)}`, href: "/admin/hub/suggestions" }).catch(() => {});
  }
  await log(a, "suggestion_added", "hub_suggestion", row.id);
  refresh();
  return { ok: "Thank you — your idea was added to the suggestion box." };
}

export async function setSuggestion(form: FormData) {
  const a = await hubActor();
  if (!a || a.kind !== "owner") redirect("/hub");
  const id = t(form, "id"); const to = t(form, "to");
  if (to === "delete") {
    await db.delete(hubSuggestions).where(eq(hubSuggestions.id, id));
    await log(a, "suggestion_deleted", "hub_suggestion", id);
  } else if (["open", "planned", "done", "dismissed"].includes(to)) {
    await db.update(hubSuggestions).set({ status: to, handledAt: to === "open" ? null : new Date() }).where(eq(hubSuggestions.id, id));
    await log(a, "suggestion_" + to, "hub_suggestion", id);
  }
  refresh();
  redirect("/admin/hub/suggestions");
}
