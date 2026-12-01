"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, cities, users, fieldSpots, marketingDropoffs, fieldTasks, teamOrientationAcks, teamAssistants } from "@/db";
import { fieldActor, ownerFirstName, type FieldActor } from "@/lib/team";
import { areaOwnerFor } from "@/lib/areas";
import { logActivity } from "@/lib/log";
import { sendEmail } from "@/lib/email";
import { notifyAdmins } from "@/lib/outreach";
import { chicagoToUtc } from "@/lib/time";
import { centralToday, addDays, dayLabel } from "@/lib/field-tasks";
import { ORIENTATION_VERSION, SECTIONS, orientationDone } from "@/lib/orientation";
import { AGES, AUDIENCE, DELIVERY, POSTER_SIZES, SPOT_KINDS, deliveryLine, materials, newQrCode } from "@/lib/field-spots";
import { BUSINESS_TYPES, CONTACT_METHODS, HEADLINES, MATERIALS, PICKABLE, RECOGNITION, STAGES, ensureLocationCodes } from "@/lib/placements";

/** Orientation, Spots & events and Marketing drop-offs (2026-11-29, owner). Everything re-checks the field actor and is logged. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const APP = () => process.env.APP_URL || "https://usenearest.com";
const refresh = () => { revalidatePath("/outreach", "layout"); revalidatePath("/admin/field", "layout"); };

async function actor(): Promise<FieldActor> {
  const a = await fieldActor();
  if (!a) throw new Error("Not allowed.");
  return a;
}
const may = (a: FieldActor, ownerId: string) => a.scope === null || ownerId === a.scope;
const who = (a: FieldActor) => a.user.firstName || a.user.email?.split("@")[0] || "Someone";

/** Bell + email to the owner when an assistant saves something they need to act on. */
async function tellOwner(a: FieldActor, ownerId: string, title: string, body: string, href: string) {
  if (!a.assistant || a.user.id === ownerId) return;
  await notifyAdmins({ kind: "field", title, body, href }, [ownerId]);
  const o = await db.query.users.findFirst({ where: eq(users.id, ownerId), columns: { email: true } });
  await sendEmail({ to: o?.email, subject: title, eyebrow: "Field team", heading: title, lines: body.split("\n"), button: { label: "Open it", url: `${APP()}${href}` }, replyTo: a.user.email ?? undefined }).catch(() => undefined);
}

/** City + ZIP → the team that owns that area. Assistants can only save places in their own team's area. */
async function place(a: FieldActor, form: FormData) {
  const street = s(form, "street", 160), state = (s(form, "state", 2) || "TX").toUpperCase(), zip = s(form, "zip", 10);
  const cityName = s(form, "city", 80).replace(/,\s*[A-Za-z]{2}$/, "");
  if (!cityName) return { error: "Enter the city." } as const;
  if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Check the ZIP code (5 digits)." } as const;
  const [city] = await db.select({ id: cities.id, name: cities.name }).from(cities).where(and(eq(cities.active, true), eq(cities.state, state), sql`lower(${cities.name}) = lower(${cityName})`)).orderBy(cities.id).limit(1);
  if (!city) return { error: "We couldn't find that city. Check the spelling (for example Frisco) and the state." } as const;
  const area = await areaOwnerFor(city.id, zip || undefined);
  if (a.scope && area && area !== a.scope) return { error: "That address is in someone else's area." } as const;
  const ownerId = area ?? a.ownerId;
  return { ok: { street: street || null, state, zip: zip || null, cityId: city.id, address: [street, `${city.name}, ${state} ${zip}`.trim()].filter(Boolean).join(", "), ownerId, city: city.name } } as const;
}

/* ───────────── Start here (orientation) ───────────── */

export async function ackSection(form: FormData) {
  const a = await actor();
  const id = s(form, "section", 20);
  if (!a.assistant || !SECTIONS.some((x) => x.id === id)) redirect("/outreach/start");
  await db.insert(teamOrientationAcks).values({ userId: a.user.id, section: id, version: ORIENTATION_VERSION }).onConflictDoNothing();
  await logActivity({ actorUserId: a.user.id, action: "field.orientation_ack", targetType: "orientation", targetId: id, after: { version: ORIENTATION_VERSION } });
  if (await orientationDone(a.user.id)) {
    await tellOwner(a, a.ownerId, `${who(a)} finished Start here`, `${who(a)} read every section of "How Nearest works" and confirmed each one. Their workspace is open.`, "/admin/field/team");
    refresh();
    redirect("/outreach/start?done=1");
  }
  refresh();
  redirect("/outreach/start#next");
}

export async function askOrientationQuestion(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const q = s(form, "q", 1000), section = SECTIONS.find((x) => x.id === s(form, "section", 20));
  if (!a.assistant) return { error: "Only assistants can send questions from here." };
  if (q.length < 3) return { error: "Type your question." };
  await tellOwner(a, a.ownerId, `${who(a)} has a question about Start here`, `Section: ${section?.title ?? "—"}\n${q}`, "/admin/field/team");
  await logActivity({ actorUserId: a.user.id, action: "field.orientation_question", targetType: "orientation", targetId: section?.id, after: { q } });
  return { ok: "Sent. You can keep going." };
}

/* ───────────── Spots & events ───────────── */

export async function saveSpot(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const name = s(form, "name", 120);
  if (!name) return { error: "Enter the spot's name." };
  const audience = AUDIENCE[s(form, "audience", 10)] ? s(form, "audience", 10) : "students";
  const kind = SPOT_KINDS[s(form, "kind", 20)] ? s(form, "kind", 20) : "other";
  const ages = AGES[s(form, "ages", 20)] ? s(form, "ages", 20) : null;
  const date = s(form, "eventDate", 10), time = s(form, "eventTime", 5) || "12:00";
  const eventAt = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? chicagoToUtc(date, time) : null;
  if (kind === "event" && !eventAt) return { error: "Enter the event's date." };
  if (eventAt && eventAt.getTime() < Date.now() - 86_400_000) return { error: "That event date has passed." };
  const whenText = s(form, "when", 160) || null;
  if (kind !== "event" && !whenText) return { error: "Write the busy days and times (for example Fri and Sat, 7–11 PM)." };
  const p = await place(a, form);
  if (p.error) return { error: p.error };
  const { city, ...where } = p.ok!;
  const [row] = await db.insert(fieldSpots).values({ ...where, name, audience, kind, ages, whenText, eventAt, source: s(form, "source", 300) || null, notes: s(form, "notes", 1000) || null, createdBy: a.user.id }).returning();
  await logActivity({ actorUserId: a.user.id, action: "field.spot_added", targetType: "field_spot", targetId: row.id, after: { name, audience, kind, city, whenText, eventAt } });
  refresh();
  return { ok: `${name} saved.` };
}

export async function removeSpot(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const row = await db.query.fieldSpots.findFirst({ where: eq(fieldSpots.id, id) });
  if (!row || !may(a, row.ownerId) || (a.assistant && row.createdBy !== a.user.id)) return;
  await db.update(fieldSpots).set({ active: false, updatedAt: new Date() }).where(eq(fieldSpots.id, id));
  await logActivity({ actorUserId: a.user.id, action: "field.spot_removed", targetType: "field_spot", targetId: id, before: { name: row.name } });
  refresh();
}

/* ───────────── Community placements (marketing drop-offs) ───────────── */

const count = (form: FormData, k: string) => { const n = Number(s(form, k, 5) || "0"); return Number.isInteger(n) && n >= 0 && n <= 2000 ? n : NaN; };
const ymd = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

/** The placement-record fields both the add form and the edit form send (business details, outreach, poster, recognition). */
function recordFields(form: FormData) {
  const category = BUSINESS_TYPES[s(form, "category", 20)] ? s(form, "category", 20) : null;
  const material = MATERIALS[s(form, "material", 20)] ? s(form, "material", 20) : null;
  const headline = HEADLINES.includes(s(form, "headline", 120)) ? s(form, "headline", 120) : HEADLINES[0];
  const contactMethod = CONTACT_METHODS[s(form, "method", 12)] ? s(form, "method", 12) : null;
  const recognitionOk = form.get("recognitionOk") === "on";
  const recognition = recognitionOk ? form.getAll("recognition").map(String).filter((x) => RECOGNITION[x]) : [];
  return {
    category, material, headline, contactMethod, recognitionOk, recognition,
    phone: s(form, "phone", 40) || null, contactEmail: s(form, "contactEmail", 120) || null, decisionMaker: s(form, "decisionMaker", 100) || null,
    approachedOn: ymd(s(form, "approachedOn", 10)) || null, followUpOn: ymd(s(form, "followUpOn", 10)) || null,
    declineReason: s(form, "declineReason", 300) || null, feedback: s(form, "feedback", 1000) || null,
    earlyRemovalOk: form.get("earlyRemovalOk") !== "off",
  };
}

/** Follow-up day set → a "Follow up with <business>" task that day for whoever saved it (her own, or shared for the owner). */
async function followUpTask(a: FieldActor, d: { id: string; name: string; ownerId: string; phone: string | null; decisionMaker: string | null }, on: string) {
  const [as] = a.assistant ? await db.select({ id: teamAssistants.id }).from(teamAssistants).where(and(eq(teamAssistants.ownerId, d.ownerId), eq(teamAssistants.userId, a.user.id), eq(teamAssistants.status, "active"))).limit(1) : [];
  await db.insert(fieldTasks).values({
    ownerId: d.ownerId, assistantId: as?.id ?? null, kind: "marketing", dueDate: on, source: a.assistant ? "assistant" : "owner", createdBy: a.user.id, minutes: 15,
    title: `Follow up with ${d.name} about the poster`, why: "They asked us to check back about putting up our poster.",
    steps: [`Call or stop by ${d.name}${d.phone ? ` (${d.phone})` : ""}${d.decisionMaker ? ` and ask for ${d.decisionMaker}` : ""}`, "Ask if we can put up the poster or counter card", "Update the placement's status"],
  });
}

export async function saveDropoff(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const name = s(form, "name", 120);
  if (!name) return { error: "Enter the business name." };
  const status = (PICKABLE as readonly string[]).includes(s(form, "status", 12)) ? s(form, "status", 12) : "approved";
  const yes = status === "approved";
  if (yes && form.get("permission") !== "on") return { error: "Only save it as Approved once they've said yes." };
  const approverName = s(form, "approver", 100);
  if (yes && !approverName) return { error: "Write who said yes (name and title)." };
  const posters = count(form, "posters"), flyers = count(form, "flyers"), cards = count(form, "cards"), displays = count(form, "displays");
  if ([posters, flyers, cards, displays].some(Number.isNaN)) return { error: "Check the numbers (0–2,000)." };
  if (yes && !(posters + flyers + cards + displays)) return { error: "Add at least one thing they'll take." };
  const posterSize = posters ? (POSTER_SIZES.includes(s(form, "posterSize", 10)) ? s(form, "posterSize", 10) : POSTER_SIZES[0]) : null;
  const delivery = DELIVERY[s(form, "delivery", 10)] ? s(form, "delivery", 10) : "anyone";
  const deliverTo = s(form, "deliverTo", 100) || null;
  if (yes && delivery === "person" && !deliverTo) return { error: "Write who to hand it to." };
  const deliverOn = yes ? s(form, "deliverOn", 10) : "";
  if (deliverOn && (!/^\d{4}-\d{2}-\d{2}$/.test(deliverOn) || deliverOn < centralToday())) return { error: "Check the drop-off day." };
  if (deliverOn && delivery !== "they") {
    const { dayProblem } = await import("@/lib/owner-calendar");
    const why = dayProblem(deliverOn, await ownerFirstName(a.ownerId));
    if (why) return { error: why };
  }
  const rec = recordFields(form);
  if (status === "declined" && !rec.declineReason) return { error: "Write why they said no." };
  if (status === "follow_up" && !rec.followUpOn) return { error: "Pick the follow-up day." };
  const photo = s(form, "photo", 600);
  const p = await place(a, form);
  if (p.error) return { error: p.error };
  if (yes && !p.ok!.street) return { error: "Enter the street address." };
  const audience = AUDIENCE[s(form, "audience", 10)] ? s(form, "audience", 10) : "students";
  const { city, ...where } = p.ok!;
  const [row] = await db.insert(marketingDropoffs).values({
    ...where, name, audience, approverName: approverName || "", approverContact: s(form, "contact", 120) || null, approvedOn: yes ? centralToday() : null,
    posters, posterSize, flyers, cards, displays, placement: s(form, "placement", 60) || null, delivery, deliverTo,
    whenText: s(form, "when", 160) || null, deliverOn: deliverOn || null, notes: s(form, "notes", 1000) || null,
    photoUrl: /^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/field\//.test(photo) ? photo : null,
    qrCode: newQrCode(), createdBy: a.user.id, status, ...rec, approachedOn: rec.approachedOn ?? centralToday(),
  }).returning();
  await ensureLocationCodes();
  if (status === "follow_up" && rec.followUpOn) await followUpTask(a, row, rec.followUpOn);
  await logActivity({ actorUserId: a.user.id, action: yes ? "field.dropoff_approved" : "field.placement_saved", targetType: "marketing_dropoff", targetId: row.id, after: { name, city, status, approverName, delivery, deliverTo, deliverOn } });
  if (!yes) { refresh(); return { ok: `${name} saved as ${STAGES[status]}.` }; }
  const mats = materials(row);
  const line = deliveryLine(row, dayLabel);
  await tellOwner(a, row.ownerId, `New approval: ${name}, ${city}`,
    `Bring: ${mats}.\n${line}\nApproved by ${approverName}${row.approverContact ? ` (${row.approverContact})` : ""}.\n${row.address}${row.notes ? `\nNote: ${row.notes}` : ""}\nAdded by ${who(a)}.`,
    "/admin/field/dropoffs");
  refresh();
  return { ok: a.assistant ? `${name} saved. ${await ownerName(row.ownerId)} got an alert with what to bring.` : `${name} saved.` };
}

async function ownerName(id: string) {
  const o = await db.query.users.findFirst({ where: eq(users.id, id), columns: { firstName: true } });
  return o?.firstName || "Your owner";
}

async function placementFor(a: FieldActor, id: string) {
  if (!ID.test(id)) return null;
  const d = await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.id, id) });
  return d && may(a, d.ownerId) ? d : null;
}

/** Edit a placement's record (details, outreach, poster, recognition) — and move it along before installation. */
export async function updatePlacement(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const d = await placementFor(a, s(form, "id", 40));
  if (!d) return { error: "Not found." };
  if (a.assistant && d.createdBy !== a.user.id && d.ownerId !== a.ownerId) return { error: "Not yours." };
  const rec = recordFields(form);
  const want = s(form, "status", 12);
  // Before it's installed the status can be picked; after that it moves with Installed / Extend / Removed only.
  const status = ["up", "removed"].includes(d.status) ? d.status : (PICKABLE as readonly string[]).includes(want) ? want : d.status;
  if (status === "approved" && d.status !== "approved" && !(s(form, "approver", 100) || d.approverName)) return { error: "Write who said yes before marking it Approved." };
  if (status === "declined" && !rec.declineReason) return { error: "Write why they said no." };
  if (status === "follow_up" && !rec.followUpOn) return { error: "Pick the follow-up day." };
  const approver = s(form, "approver", 100) || d.approverName;
  const set = { ...rec, status, approverName: approver, approverContact: s(form, "contact", 120) || d.approverContact, placement: s(form, "placement", 60) || d.placement,
    notes: s(form, "notes", 1000) || null, approvedOn: status === "approved" && !d.approvedOn ? centralToday() : d.approvedOn, approachedOn: rec.approachedOn ?? d.approachedOn, updatedAt: new Date() };
  await db.update(marketingDropoffs).set(set).where(eq(marketingDropoffs.id, d.id));
  if (status === "follow_up" && rec.followUpOn && rec.followUpOn !== d.followUpOn) await followUpTask(a, { ...d, ...rec }, rec.followUpOn);
  await logActivity({ actorUserId: a.user.id, action: "field.placement_edited", targetType: "marketing_dropoff", targetId: d.id,
    before: { status: d.status, category: d.category, material: d.material, headline: d.headline, recognitionOk: d.recognitionOk }, after: { status, category: rec.category, material: rec.material, headline: rec.headline, recognitionOk: rec.recognitionOk } });
  if (status === "approved" && d.status !== "approved") await tellOwner(a, d.ownerId, `New approval: ${d.name}`, `${d.name} said yes to a poster.\n${d.address ?? ""}\nAdded by ${who(a)}.`, `/admin/field/dropoffs/${d.id}`);
  refresh();
  return { ok: "Saved." };
}

/** The placement authorization: who approved it and when (typed name = their documented approval). */
export async function recordAgreement(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const d = await placementFor(a, s(form, "id", 40));
  if (!d) return { error: "Not found." };
  const signed = s(form, "signedName", 100);
  if (signed.length < 2) return { error: "Type the name of the person who approved it (their signature)." };
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm they approved the placement." };
  const start = ymd(s(form, "startOn", 10)), end = ymd(s(form, "endOn", 10));
  if (start && end && end < start) return { error: "The take-down day is before the start day." };
  // No set time frame: an end day is saved only when the business gave one.
  const startOn = start || d.startOn || null, endOn = end || null;
  await db.update(marketingDropoffs).set({ agreementName: signed, agreementAt: new Date(), agreementBy: a.user.id, startOn, endOn,
    earlyRemovalOk: form.get("earlyRemovalOk") === "on", recognitionOk: form.get("recognitionOk") === "on", updatedAt: new Date() }).where(eq(marketingDropoffs.id, d.id));
  await logActivity({ actorUserId: a.user.id, action: "field.placement_agreement", targetType: "marketing_dropoff", targetId: d.id, after: { signed, startOn, endOn } });
  refresh();
  return { ok: "Approval saved to this placement." };
}

/**
 * Installed: it's up. No set time frame — it stays until the business asks us to take it down. Only when the business
 * gave a take-down day is a take-down task made for that day (for whoever added it, or the owner).
 */
export async function markDropoffUp(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const d = await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.id, id) });
  if (!d || !may(a, d.ownerId) || d.status !== "approved") return;
  const startOn = d.startOn && d.startOn >= centralToday() ? d.startOn : centralToday();
  const endOn = d.endOn && d.endOn > startOn ? d.endOn : null;
  const task = endOn ? await takeDownTask(a, d, endOn) : null;
  await db.update(marketingDropoffs).set({ status: "up", deliveredAt: new Date(), deliveredBy: a.user.id, startOn, endOn, removalTaskId: task?.id ?? null, updatedAt: new Date() }).where(eq(marketingDropoffs.id, id));
  await logActivity({ actorUserId: a.user.id, action: "field.dropoff_up", targetType: "marketing_dropoff", targetId: id, after: { startOn, endOn } });
  refresh();
}

/** "Take down our poster at …" on the day the business asked for (for whoever added it, or the owner). */
async function takeDownTask(a: FieldActor, d: typeof marketingDropoffs.$inferSelect, on: string) {
  const [as] = d.createdBy ? await db.select({ id: teamAssistants.id }).from(teamAssistants).where(and(eq(teamAssistants.ownerId, d.ownerId), eq(teamAssistants.userId, d.createdBy), eq(teamAssistants.status, "active"))).limit(1) : [];
  const [task] = await db.insert(fieldTasks).values({
    ownerId: d.ownerId, assistantId: as?.id ?? null, kind: "marketing", dueDate: on, source: a.assistant ? "assistant" : "owner", createdBy: a.user.id, minutes: 20, priority: "high",
    title: `Take down our poster at ${d.name}`, why: `${d.name} asked us to take our materials down on ${dayLabel(on)}.`,
    steps: [`Stop by ${d.name}${d.address ? ` (${d.address})` : ""}${d.approverName ? ` and let ${d.approverName} know` : ""}`, "Take down the poster / counter card and thank them", "Then tap Mark removed on the placement"],
  }).returning();
  return task;
}

/**
 * The business asked for a take-down day (or changed it, or no longer wants one). Sets end_on and makes / moves / closes
 * the take-down task. Blank = stays up until they ask.
 */
export async function extendPlacement(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const d = await placementFor(a, s(form, "id", 40));
  if (!d || d.status !== "up") return { error: "Only a placement that's up can have a take-down day." };
  const endOn = ymd(s(form, "endOn", 10)) || null;
  if (endOn && endOn < centralToday()) return { error: "Pick today or a later day." };
  const note = s(form, "note", 300);
  const open = sql`${fieldTasks.status} in ('todo','work','back')`;
  let taskId = d.removalTaskId;
  if (!endOn) { if (taskId) await db.delete(fieldTasks).where(and(eq(fieldTasks.id, taskId), open)); taskId = null; }
  else if (taskId) await db.update(fieldTasks).set({ dueDate: endOn, updatedAt: new Date() }).where(and(eq(fieldTasks.id, taskId), open));
  else taskId = (await takeDownTask(a, d, endOn)).id;
  await db.update(marketingDropoffs).set({ endOn, removalTaskId: taskId, extendedAt: d.endOn && endOn && endOn > d.endOn ? new Date() : d.extendedAt,
    feedback: note ? [d.feedback, `${endOn ? `Take-down day ${endOn}` : "No take-down day"}: ${note}`].filter(Boolean).join("\n") : d.feedback, updatedAt: new Date() }).where(eq(marketingDropoffs.id, d.id));
  await logActivity({ actorUserId: a.user.id, action: "field.placement_takedown_day", targetType: "marketing_dropoff", targetId: d.id, before: { endOn: d.endOn }, after: { endOn, note } });
  refresh();
  return { ok: endOn ? `Take-down day set: ${dayLabel(endOn)}.` : "No take-down day — it stays up until they ask." };
}

export async function markDropoffRemoved(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const d = await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.id, id) });
  if (!d || !may(a, d.ownerId) || (a.assistant && d.createdBy !== a.user.id && d.status !== "up")) return;
  await db.update(marketingDropoffs).set({ status: "removed", removedOn: centralToday(), updatedAt: new Date() }).where(eq(marketingDropoffs.id, id));
  // The take-down is done — close its task (counted as finished by whoever removed it).
  if (d.removalTaskId) await db.update(fieldTasks).set({ status: a.assistant ? "done" : "approved", doneAt: new Date(), completedBy: a.user.id, updatedAt: new Date() }).where(and(eq(fieldTasks.id, d.removalTaskId), sql`${fieldTasks.status} in ('todo','work','back')`));
  await logActivity({ actorUserId: a.user.id, action: "field.dropoff_removed", targetType: "marketing_dropoff", targetId: id, before: { status: d.status }, after: { removedOn: centralToday() } });
  refresh();
}

/** Photo of it up (Uploader → field/<userId>/dropoff/). */
export async function addDropoffPhoto(id: string, urls: string[]): Promise<{ error?: string }> {
  const a = await actor();
  const d = ID.test(id) ? await db.query.marketingDropoffs.findFirst({ where: eq(marketingDropoffs.id, id) }) : null;
  if (!d || !may(a, d.ownerId)) return { error: "Not found." };
  const url = urls.find((u) => u.includes(`.public.blob.vercel-storage.com/field/${a.user.id}/dropoff/`));
  if (!url) return { error: "Upload a photo." };
  await db.update(marketingDropoffs).set(d.status === "approved" ? { photoUrl: url, updatedAt: new Date() } : { deliveredPhoto: url, updatedAt: new Date() }).where(eq(marketingDropoffs.id, id));
  await logActivity({ actorUserId: a.user.id, action: "field.dropoff_photo", targetType: "marketing_dropoff", targetId: id, after: { url } });
  refresh();
  return {};
}
