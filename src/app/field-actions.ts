"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db, cities, cardPlaces, fieldContacts, fieldTouches, fieldSteps, fieldPopups, adDrafts, adSpend, platformSettings, prospects,
  teamAssistants, users, adminMembers, voucherDistributions, voucherDistributionEvents, areaCities, areaZips,
} from "@/db";
import { fieldActor, mayWork, ownerFirstName, type FieldActor, newTeamToken, TEAM_INVITE_DAYS, MAX_TEAM_ASSISTANTS } from "@/lib/team";
import { placeOwnerId, STEP_KINDS, TOUCH_KINDS, DEFAULT_CARDS_PER_ORG } from "@/lib/field";
import { areaOwnerFor, applyStartingSplit } from "@/lib/areas";
import { ORG_KINDS, locationKey } from "@/lib/distribution";
import { TRACKING_FIELDS } from "@/lib/tracking";
import { logActivity } from "@/lib/log";
import { sendEmail } from "@/lib/email";
import { notifyAdmins, checkProspect, normEmail, normPhone, resolvePlace, resolveCategory, logProspect } from "@/lib/outreach";
import { chicagoToUtc, fmtDate } from "@/lib/time";

/**
 * Field work actions (2026-11-22) — used by owners (Admin → Field team) and owners' assistants (/outreach). Every action
 * re-checks who is acting and that the organization / pop-up / ad belongs to an owner they work for (fieldActor +
 * mayWork). Assistants can never approve their own card requests or ads. Everything is written to the activity log.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const APP = () => process.env.APP_URL || "https://usenearest.com";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const refresh = () => { revalidatePath("/outreach", "layout"); revalidatePath("/admin/field", "layout"); revalidatePath("/admin/areas"); };

async function actor(): Promise<FieldActor> {
  const a = await fieldActor();
  if (!a) throw new Error("Not allowed.");
  return a;
}
const who = (a: FieldActor) => a.user.firstName || a.user.email?.split("@")[0] || "Someone";

/** When an assistant books or asks for something, the owner gets a bell and an email. */
async function tellOwner(a: FieldActor, ownerId: string, title: string, body: string, href: string) {
  if (!a.assistant || a.user.id === ownerId) return;
  await notifyAdmins({ kind: "field", title, body, href }, [ownerId]);
  const o = await db.query.users.findFirst({ where: eq(users.id, ownerId), columns: { email: true, firstName: true } });
  await sendEmail({ to: o?.email, subject: title, eyebrow: "Field team", heading: title, lines: [body], button: { label: "Open it", url: `${APP()}${href}` }, replyTo: a.user.email ?? undefined }).catch(() => undefined);
}

async function findCity(name: string, state: string) {
  const n = name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  // Some cities exist more than once (older records, e.g. Dallas) — they share one area, so the first one is fine.
  const m = await db.select({ id: cities.id, name: cities.name }).from(cities).where(and(eq(cities.active, true), eq(cities.state, state), sql`lower(${cities.name}) = lower(${n})`)).orderBy(cities.id).limit(1);
  return m[0] ?? null;
}
const when = (date: string, time: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? chicagoToUtc(date, time) : null);

async function placeFor(a: FieldActor, placeId: string) {
  if (!ID.test(placeId)) return null;
  const place = await db.query.cardPlaces.findFirst({ where: eq(cardPlaces.id, placeId) });
  if (!place) return null;
  const ownerId = await placeOwnerId(place.id);
  if (!mayWork(a, ownerId)) return null;
  if (a.assistant && !place.shared && place.createdBy !== a.user.id && place.assignedTo !== a.user.id) return null;
  return { place, ownerId: ownerId! };
}

/**
 * Only the person an organization is assigned to works it (2026-11-23) — the one who added it, until they release it.
 * Returns an error to show, or null when this person may work it.
 */
async function workProblem(a: FieldActor, place: typeof cardPlaces.$inferSelect): Promise<string | null> {
  if (place.openToClaim) return "This organization is open — tap Claim it first so nobody doubles up.";
  const worker = place.assignedTo ?? place.createdBy;
  if (!worker || worker === a.user.id) return null;
  const w = await db.query.users.findFirst({ where: eq(users.id, worker), columns: { firstName: true } });
  return `${w?.firstName ?? "Someone else"} is working this organization. Ask them to release it to you${a.assistant ? "" : ", or tap Take it over"}.`;
}

/* ───────────── Organizations ───────────── */

/** Contact text → phone or email. */
const phoneOrEmail = (c: string) => ({ phone: c && !c.includes("@") ? c : null, email: c.includes("@") ? c.toLowerCase() : null });

/**
 * Cards for an organization from its area owner's published cards (GRANTED cards first). Owners assign right away;
 * assistants ask and wait for approval. The inventory check is inside the insert.
 */
async function giveCards(a: FieldActor, place: typeof cardPlaces.$inferSelect, ownerId: string, qty: number, opts: { batchId?: string; date?: string; notes?: string | null }): Promise<FormState> {
  const { cardSupply } = await import("@/lib/field");
  const supply = await cardSupply(ownerId);
  const pick = supply.find((x) => x.id === opts.batchId) ?? supply.find((x) => x.label === "GRANTED cards" && x.left >= qty) ?? supply.find((x) => x.left >= qty) ?? null;
  if (!pick) return { error: supply.length ? `Only ${Math.max(...supply.map((x) => x.left))} cards are left.` : "There are no published cards for this area yet." };
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return { error: "Enter how many cards." };
  const day = opts.date ?? "";
  const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T17:00:00Z`) : new Date();
  const isRequest = !!a.assistant;
  const status = isRequest ? "planned" : "assigned";
  const notes = opts.notes || null;
  const r = await db.execute(sql`insert into voucher_distributions (batch_id, place_id, quantity, delivered, status, distributed_at, notes, created_by, requested_by, approved_by, approved_at, updated_at)
    select ${pick.id}, ${place.id}, ${qty}, 0, ${status}, ${at.toISOString()}, ${notes}, ${a.user.id}, ${isRequest ? a.user.id : null}, ${isRequest ? null : a.user.id}, ${isRequest ? null : new Date().toISOString()}, now()
    where (select coalesce(sum(quantity), 0) from voucher_distributions where batch_id = ${pick.id} and status <> 'cancelled') + ${qty} <= ${pick.count}
    returning id`);
  const row = r.rows[0] as { id: string } | undefined;
  if (!row) return { error: `Only ${pick.left} cards are left.` };
  const after = { place: place.name, quantity: qty, status, date: at, notes, request: isRequest };
  await db.insert(voucherDistributionEvents).values({ distributionId: row.id, actorId: a.user.id, action: isRequest ? "requested" : "created", after });
  await logActivity({ actorUserId: a.user.id, action: isRequest ? "field.cards_requested" : "vouchers.assigned", targetType: "voucher_distribution", targetId: row.id, after });
  await tellOwner(a, ownerId, `Card request — ${place.name}`, `${who(a)} asked for ${qty} cards for ${place.name}. Approve or decline it in Field team.`, "/admin/field#requests");
  revalidatePath("/admin/my-vouchers"); revalidatePath("/admin/cards");
  return { ok: isRequest ? `${qty} cards requested — waiting for approval.` : `${qty} cards assigned to ${place.name}.` };
}

/** A meeting or drop-off on an organization's calendar. */
async function bookStep(a: FieldActor, place: typeof cardPlaces.$inferSelect, ownerId: string, v: { kind: string; at: Date; contactId?: string | null; meetWith?: string | null; link?: string | null; notes?: string | null }) {
  const [row] = await db.insert(fieldSteps).values({
    placeId: place.id, ownerId, kind: v.kind, startsAt: v.at, contactId: v.contactId ?? null, meetWith: v.meetWith || null, link: v.link || null, notes: v.notes || null, createdBy: a.user.id,
  }).returning();
  await logActivity({ actorUserId: a.user.id, action: "field.step_booked", targetType: "card_place", targetId: place.id, after: { id: row.id, kind: v.kind, at: v.at } });
  const day = v.at.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  await tellOwner(a, ownerId, `${STEP_KINDS[v.kind]} booked — ${place.name}`, `${who(a)} booked a ${STEP_KINDS[v.kind].toLowerCase()} at ${place.name}${place.address ? `, ${place.address}` : ""} on ${day}.`, `/admin/field/org/${place.id}`);
  return day;
}

/**
 * Add an organization — everything on one screen (2026-11-25, owner): the place, who you spoke to, the program manager,
 * who takes the drop-off, how many cards they want (assigned now by an owner, asked for by an assistant), whether they
 * want more info in person (with the meet-up date and time), the drop-off date and notes. Opens the organization after.
 */
export async function fieldAddOrg(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const name = s(form, "name", 120);
  const kind = ORG_KINDS[s(form, "kind", 30)] ? s(form, "kind", 30) : "other";
  const street = s(form, "street", 160), state = (s(form, "state", 2) || "TX").toUpperCase(), zip = s(form, "zip", 10);
  if (!name) return { error: "Enter the organization's name." };
  if (street.length < 5 || !/\d/.test(street)) return { error: "Enter the street address (number and street)." };
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Enter the 5-digit ZIP code." };
  const city = await findCity(s(form, "city", 80), state);
  if (!city) return { error: "We couldn't find that city. Check the spelling (for example Frisco) and the state." };
  const owner = await areaOwnerFor(city.id, zip);
  if (a.scope && owner && owner !== a.scope) return { error: "That address is in another owner's area. Ask the main owner if it should be yours." };
  const wantsInfo = ["yes", "no"].includes(s(form, "wantsInfo", 3)) ? s(form, "wantsInfo", 3) : null;
  const qtyText = s(form, "cards", 6);
  const qty = qtyText ? Number(qtyText) : 0;
  if (qtyText && (!Number.isInteger(qty) || qty < 0 || qty > 1000)) return { error: "Enter how many cards they want (0–1,000)." };
  const meet = wantsInfo === "yes" ? when(s(form, "meetDate", 10), s(form, "meetTime", 5)) : null;
  if (wantsInfo === "yes" && (s(form, "meetDate", 10) || s(form, "meetTime", 5)) && !meet) return { error: "Enter both the meet-up date and time." };
  if (meet && meet.getTime() < Date.now() - 86400000) return { error: "That meet-up date has passed." };
  const drop = when(s(form, "dropDate", 10), s(form, "dropTime", 5));
  if ((s(form, "dropDate", 10) || s(form, "dropTime", 5)) && !drop) return { error: "Enter both the drop-off date and time." };
  if (drop && drop.getTime() < Date.now() - 86400000) return { error: "That drop-off date has passed." };
  // Assistants book the owner only inside her open time (owner calendar, 2026-11-30).
  if (a.assistant) {
    const { bookingProblem } = await import("@/lib/owner-calendar");
    const boss = await ownerFirstName(a.ownerId);
    for (const at of [meet, drop]) if (at) { const why = await bookingProblem(a.ownerId, at, 60, boss); if (why) return { error: why }; }
    if (meet && drop && Math.abs(meet.getTime() - drop.getTime()) < 90 * 60_000) return { error: `The meet-up and drop-off are too close together for ${boss} — leave at least an hour and a half between them.` };
  }

  const spoke = s(form, "contactName", 100), spokeContact = s(form, "contact", 120), spokeTitle = s(form, "contactTitle", 80);
  const pm = s(form, "programManager", 100), pmContact = s(form, "programManagerContact", 120);
  const dropTo = s(form, "dropoffTo", 100), dropContact = s(form, "dropoffContact", 120);
  const [p] = await db.insert(cardPlaces).values({
    name, kind, street, state, zip, cityId: city.id, address: `${street}, ${city.name}, ${state} ${zip}`,
    contactName: spoke || null, contact: spokeContact || null, spokeToTitle: spokeTitle || null,
    programManager: pm || null, programManagerContact: pmContact || null, dropoffTo: dropTo || null, dropoffContact: dropContact || null,
    wantsInfo, cardsWanted: qty || null, notes: s(form, "notes", 2000) || null,
    locationKey: locationKey(name, street, zip.slice(0, 5)), createdBy: a.user.id, assignedTo: a.user.id, shared: form.get("share") === "on",
  }).onConflictDoNothing().returning();
  if (!p) return { error: `${name} at ${street} is already listed — search for it on Organizations.` };

  // The people become contacts, so meetings and calls can be logged "with" them.
  const people: { name: string; title: string | null; c: string }[] = [];
  if (spoke) people.push({ name: spoke, title: spokeTitle || null, c: spokeContact });
  if (pm && pm.toLowerCase() !== spoke.toLowerCase()) people.push({ name: pm, title: "Program manager", c: pmContact });
  if (dropTo && ![spoke, pm].map((x) => x.toLowerCase()).includes(dropTo.toLowerCase())) people.push({ name: dropTo, title: "Takes the card drop-off", c: dropContact });
  const made = people.length ? await db.insert(fieldContacts).values(people.map((x) => ({ placeId: p.id, name: x.name, title: x.title, ...phoneOrEmail(x.c), createdBy: a.user.id }))).returning() : [];
  const idOf = (n: string) => made.find((m) => m.name.toLowerCase() === n.toLowerCase())?.id ?? null;

  await logActivity({ actorUserId: a.user.id, action: "field.org_added", targetType: "card_place", targetId: p.id, after: { name, kind, street, city: city.name, state, zip, shared: p.shared, cardsWanted: qty || null, wantsInfo } });
  const ownerId = (await placeOwnerId(p.id)) ?? a.ownerId;
  const done: string[] = [`${name} added`];
  if (meet) done.push(`meet-up set for ${await bookStep(a, p, ownerId, { kind: "meeting", at: meet, contactId: idOf(pm || spoke), meetWith: pm || spoke || null, notes: "Wants more info in person." })}`);
  if (drop) done.push(`drop-off set for ${await bookStep(a, p, ownerId, { kind: "dropoff", at: drop, contactId: idOf(dropTo || pm || spoke), meetWith: dropTo || pm || spoke || null, notes: qty ? `${qty} cards` : null })}`);
  if (qty) {
    const r = await giveCards(a, p, ownerId, qty, { date: s(form, "dropDate", 10), notes: dropTo ? `Drop off to ${dropTo}` : null });
    done.push(r.ok ? r.ok.replace(/\.$/, "") : `cards not assigned yet: ${r.error}`);
  }
  if (p.shared) {
    const { teamNotify } = await import("@/lib/team-room");
    await teamNotify(a.ownerId, "all", a.user.id, `New organization — ${name}`, `${who(a)} added ${name} (${street}, ${city.name}) and is working it.`, `/org/${p.id}`, false);
  }
  refresh();
  const base = s(form, "base", 40) === "/outreach" ? "/outreach" : "/admin/field";
  redirect(`${base}/org/${p.id}?saved=${encodeURIComponent(done.join(" · ") + ".")}`);
}

/* ── To-call list (2026-11-29, owner): save places now (from a web search, a directory…), call them later ── */

type NewPlace = { name: string; kind: string; street: string; city: string; state: string; zip: string; phone: string; website: string; note: string };

/** Adds one organization nobody has contacted yet (no call, no visit details). Same area + duplicate rules as every other add. */
async function addToCall(a: FieldActor, v: NewPlace): Promise<{ id: string } | { error: string }> {
  if (!v.name) return { error: "Enter the organization's name." };
  if (v.street.length < 5 || !/\d/.test(v.street)) return { error: `${v.name}: enter the street address (number and street).` };
  if (!/^\d{5}(-\d{4})?$/.test(v.zip)) return { error: `${v.name}: enter the 5-digit ZIP code.` };
  const city = await findCity(v.city, v.state);
  if (!city) return { error: `${v.name}: we couldn't find the city "${v.city}".` };
  const owner = await areaOwnerFor(city.id, v.zip);
  if (a.scope && owner && owner !== a.scope) return { error: `${v.name}: that address is in another owner's area.` };
  const notes = [v.website && `Website: ${v.website}`, v.note].filter(Boolean).join("\n") || null;
  const [p] = await db.insert(cardPlaces).values({
    name: v.name, kind: ORG_KINDS[v.kind] ? v.kind : "other", street: v.street, state: v.state, zip: v.zip, cityId: city.id,
    address: `${v.street}, ${city.name}, ${v.state} ${v.zip}`, contact: v.phone || null, notes,
    locationKey: locationKey(v.name, v.street, v.zip.slice(0, 5)), createdBy: a.user.id, assignedTo: a.user.id, shared: true,
  }).onConflictDoNothing().returning({ id: cardPlaces.id });
  if (!p) return { error: `${v.name} at ${v.street} is already listed.` };
  await logActivity({ actorUserId: a.user.id, action: "field.org_saved_to_call", targetType: "card_place", targetId: p.id, after: { name: v.name, kind: v.kind, street: v.street, city: city.name, zip: v.zip } });
  return { id: p.id };
}

/** "+ Add places to call later" — one at a time; the form stays open for the next one. */
export async function fieldSaveForLater(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const r = await addToCall(a, {
    name: s(form, "name", 120), kind: s(form, "kind", 30), street: s(form, "street", 160), city: s(form, "city", 80),
    state: (s(form, "state", 2) || "TX").toUpperCase(), zip: s(form, "zip", 10), phone: s(form, "phone", 40), website: s(form, "website", 200), note: s(form, "note", 1000),
  });
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: `${s(form, "name", 120)} saved to your to-call list. Add the next one.` };
}

/** "Paste a list" — one place per line: Name | Street | City | ZIP | Phone (tabs from a spreadsheet work too). Up to 50 lines. */
export async function fieldPasteList(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const kind = s(form, "kind", 30), state = (s(form, "state", 2) || "TX").toUpperCase();
  const lines = String(form.get("list") ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: "Paste at least one line: Name | Street | City | ZIP | Phone." };
  if (lines.length > 50) return { error: "Up to 50 lines at a time." };
  let saved = 0; const skipped: string[] = [];
  for (const line of lines) {
    const [name = "", street = "", city = "", zip = "", phone = ""] = line.split(/\t|\s*\|\s*/).map((x) => x.trim());
    if (/^name$/i.test(name)) continue; // a header row
    const r = await addToCall(a, { name: name.slice(0, 120), kind, street: street.slice(0, 160), city: city.slice(0, 80), state, zip: zip.slice(0, 10), phone: phone.slice(0, 40), website: "", note: "" });
    if ("error" in r) skipped.push(r.error); else saved++;
  }
  refresh();
  if (!saved) return { error: `Nothing saved. ${skipped.slice(0, 5).join(" ")}` };
  return { ok: `${saved} saved to your to-call list.${skipped.length ? ` Skipped ${skipped.length}: ${skipped.slice(0, 5).join(" ")}${skipped.length > 5 ? " …" : ""}` : ""}` };
}

/* ── Call log (2026-11-28, owner): every try on an organization, how it went, and a call-back task ── */

/** Reads the call part of a form (shared by Log a call and Add and log a call). */
async function readCall(form: FormData) {
  const { CALL_OUTCOMES } = await import("@/lib/field-calls");
  const outcome = s(form, "outcome", 20);
  if (!CALL_OUTCOMES[outcome]) return { error: "Choose how it went." } as const;
  const howIn = s(form, "how", 10);
  const how = ["call", "email", "text", "visit"].includes(howIn) ? howIn : outcome === "emailed" ? "email" : "call";
  const date = s(form, "date", 10), time = s(form, "time", 5);
  const at = (date && time ? when(date, time) : null) ?? new Date();
  const cb = s(form, "callBack", 10);
  if (cb && !/^\d{4}-\d{2}-\d{2}$/.test(cb)) return { error: "Check the call-back date." } as const;
  const { centralToday, addDays } = await import("@/lib/field-tasks");
  if (cb && cb < centralToday()) return { error: "The call-back date has passed." } as const;
  if (cb && cb > addDays(centralToday(), 90)) return { error: "Pick a call-back date within 90 days." } as const;
  if (cb && outcome === "not_interested") return { error: "They're not interested — no call-back needed." } as const;
  return { ok: { outcome, how, at, callBackOn: cb || null, person: s(form, "person", 100) || null, note: s(form, "note", 1000) || null } } as const;
}

async function saveCall(a: FieldActor, place: typeof cardPlaces.$inferSelect, ownerId: string, c: NonNullable<Awaited<ReturnType<typeof readCall>>["ok"]>, contactId: string | null) {
  const { logCall } = await import("@/lib/field-calls");
  const r = await logCall({ place, ownerId, by: { id: a.user.id, assistantId: a.assistant?.id ?? null, ownerView: !a.assistant }, ...c, contactId });
  await logActivity({ actorUserId: a.user.id, action: "field.call_logged", targetType: "card_place", targetId: place.id, after: { outcome: c.outcome, how: c.how, callBackOn: c.callBackOn, taskId: r.taskId, finishedTasks: r.finished } });
  const { dayLabel } = await import("@/lib/field-tasks");
  const parts = [`${r.label} saved for ${place.name}`];
  if (r.taskId) parts.push(`call-back task set for ${dayLabel(c.callBackOn!)}`);
  if (r.finished) parts.push(`${r.finished === 1 ? "the call-back task is" : `${r.finished} call-back tasks are`} done`);
  if (r.tries >= 3) parts.push(`${r.tries} tries with no answer — try a visit or an email next`);
  return parts.join(" · ") + ".";
}

/** Log a call (or email, text, visit) on an organization: how it went, who, a note, and an optional call-back day. */
export async function fieldLogCall(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const f = await placeFor(a, s(form, "placeId", 40));
  if (!f) return { error: "That organization isn't in your area." };
  const busy = await workProblem(a, f.place); if (busy) return { error: busy };
  const c = await readCall(form);
  if (c.error) return { error: c.error };
  const contactId = ID.test(s(form, "contactId", 40)) ? s(form, "contactId", 40) : null;
  const msg = await saveCall(a, f.place, f.ownerId, c.ok!, contactId);
  refresh();
  return { ok: msg };
}

/** Calling an organization that isn't listed yet: add just the place + phone and log the call in one step. */
export async function fieldQuickCall(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const name = s(form, "name", 120);
  const kind = ORG_KINDS[s(form, "kind", 30)] ? s(form, "kind", 30) : "other";
  const street = s(form, "street", 160), state = (s(form, "state", 2) || "TX").toUpperCase(), zip = s(form, "zip", 10), phone = s(form, "phone", 40);
  if (!name) return { error: "Enter the organization's name." };
  if (street.length < 5 || !/\d/.test(street)) return { error: "Enter the street address (number and street) — it's on Google Maps." };
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Enter the 5-digit ZIP code." };
  const city = await findCity(s(form, "city", 80), state);
  if (!city) return { error: "We couldn't find that city. Check the spelling (for example Frisco) and the state." };
  const owner = await areaOwnerFor(city.id, zip);
  if (a.scope && owner && owner !== a.scope) return { error: "That address is in another owner's area. Ask the main owner if it should be yours." };
  const c = await readCall(form);
  if (c.error) return { error: c.error };
  const person = c.ok!.person;
  const [p] = await db.insert(cardPlaces).values({
    name, kind, street, state, zip, cityId: city.id, address: `${street}, ${city.name}, ${state} ${zip}`,
    contact: phone || null, contactName: c.ok!.outcome === "talked" ? person : null,
    locationKey: locationKey(name, street, zip.slice(0, 5)), createdBy: a.user.id, assignedTo: a.user.id, shared: true,
  }).onConflictDoNothing().returning();
  if (!p) return { error: `${name} at ${street} is already listed — search for it below and tap Log a call on it.` };
  let contactId: string | null = null;
  if (person) contactId = (await db.insert(fieldContacts).values({ placeId: p.id, name: person, ...phoneOrEmail(phone), createdBy: a.user.id }).returning())[0].id;
  await logActivity({ actorUserId: a.user.id, action: "field.org_added", targetType: "card_place", targetId: p.id, after: { name, kind, street, city: city.name, state, zip, quick: true } });
  const ownerId = (await placeOwnerId(p.id)) ?? a.ownerId;
  const msg = await saveCall(a, p, ownerId, c.ok!, contactId);
  refresh();
  return { ok: `${name} added. ${msg} Fill in the rest on its page when you reach them.` };
}

/** Edit the organization's details (who we spoke to, program manager, drop-off person, more info, cards wanted, notes). */
export async function fieldSaveOrgInfo(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const f = await placeFor(a, s(form, "placeId", 40));
  if (!f) return { error: "That organization isn't in your area." };
  const busy = await workProblem(a, f.place); if (busy) return { error: busy };
  const qtyText = s(form, "cards", 6), qty = qtyText ? Number(qtyText) : null;
  if (qty !== null && (!Number.isInteger(qty) || qty < 0 || qty > 1000)) return { error: "Enter how many cards they want (0–1,000)." };
  const v = {
    contactName: s(form, "contactName", 100) || null, contact: s(form, "contact", 120) || null, spokeToTitle: s(form, "contactTitle", 80) || null,
    programManager: s(form, "programManager", 100) || null, programManagerContact: s(form, "programManagerContact", 120) || null,
    dropoffTo: s(form, "dropoffTo", 100) || null, dropoffContact: s(form, "dropoffContact", 120) || null,
    wantsInfo: ["yes", "no"].includes(s(form, "wantsInfo", 3)) ? s(form, "wantsInfo", 3) : null, cardsWanted: qty || null, notes: s(form, "notes", 2000) || null,
  };
  const before = Object.fromEntries(Object.keys(v).map((k) => [k, (f.place as Record<string, unknown>)[k] ?? null]));
  await db.update(cardPlaces).set(v).where(eq(cardPlaces.id, f.place.id));
  // New names become contacts so they can be picked for calls and meetings.
  const have = (await db.select({ name: fieldContacts.name }).from(fieldContacts).where(eq(fieldContacts.placeId, f.place.id))).map((x) => x.name.toLowerCase());
  const add = ([[v.contactName, v.spokeToTitle, v.contact], [v.programManager, "Program manager", v.programManagerContact], [v.dropoffTo, "Takes the card drop-off", v.dropoffContact]] as const)
    .filter(([n]) => n && !have.includes(n.toLowerCase())).filter(([n], i, arr) => arr.findIndex(([m]) => m!.toLowerCase() === n!.toLowerCase()) === i);
  if (add.length) await db.insert(fieldContacts).values(add.map(([n, t, c]) => ({ placeId: f.place.id, name: n!, title: t ?? null, ...phoneOrEmail(c ?? ""), createdBy: a.user.id })));
  await logActivity({ actorUserId: a.user.id, action: "field.org_details", targetType: "card_place", targetId: f.place.id, before, after: v });
  refresh();
  return { ok: "Saved." };
}

export async function fieldAddContact(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const f = await placeFor(a, s(form, "placeId", 40));
  if (!f) return { error: "That organization isn't in your area." };
  const busy = await workProblem(a, f.place); if (busy) return { error: busy };
  const name = s(form, "name", 100), email = s(form, "email", 160).toLowerCase(), phone = s(form, "phone", 30);
  if (!name) return { error: "Enter the person's name." };
  if (email && !EMAIL.test(email)) return { error: "Check the email address." };
  const [c] = await db.insert(fieldContacts).values({ placeId: f.place.id, name, title: s(form, "title", 80) || null, phone: phone || null, email: email || null, notes: s(form, "notes", 500) || null, createdBy: a.user.id }).returning();
  await logActivity({ actorUserId: a.user.id, action: "field.contact_added", targetType: "card_place", targetId: f.place.id, after: { name, id: c.id } });
  refresh();
  return { ok: `${name} added.` };
}

export async function fieldLogTouch(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const kind = TOUCH_KINDS[s(form, "kind", 10)] ? s(form, "kind", 10) : "";
  const summary = s(form, "summary", 2000);
  if (!kind) return { error: "Choose call, email, text, visit or note." };
  if (!summary) return { error: "Write what happened." };
  const at = when(s(form, "date", 10), s(form, "time", 5)) ?? new Date();
  const contactId = ID.test(s(form, "contactId", 40)) ? s(form, "contactId", 40) : null;
  const popupId = s(form, "popupId", 40);
  if (ID.test(popupId)) {
    const p = await db.query.fieldPopups.findFirst({ where: eq(fieldPopups.id, popupId) });
    if (!p || !mayWork(a, p.ownerId)) return { error: "That pop-up isn't yours." };
    await db.insert(fieldTouches).values({ popupId, kind, summary, at, createdBy: a.user.id });
  } else {
    const f = await placeFor(a, s(form, "placeId", 40));
    if (!f) return { error: "That organization isn't in your area." };
    const busy = await workProblem(a, f.place); if (busy) return { error: busy };
    await db.insert(fieldTouches).values({ placeId: f.place.id, contactId, kind, summary, at, createdBy: a.user.id });
  }
  await logActivity({ actorUserId: a.user.id, action: "field.touch", targetType: ID.test(popupId) ? "field_popup" : "card_place", targetId: ID.test(popupId) ? popupId : s(form, "placeId", 40), after: { kind, summary: summary.slice(0, 200) } });
  refresh();
  return { ok: "Saved to the timeline." };
}

export async function fieldAddStep(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const f = await placeFor(a, s(form, "placeId", 40));
  if (!f) return { error: "That organization isn't in your area." };
  const busy = await workProblem(a, f.place); if (busy) return { error: busy };
  const kind = STEP_KINDS[s(form, "kind", 10)] ? s(form, "kind", 10) : "";
  if (!kind) return { error: "Choose in-person meeting, virtual meeting or drop-off." };
  const at = when(s(form, "date", 10), s(form, "time", 5));
  if (!at) return { error: "Enter the date and time." };
  if (at.getTime() < Date.now() - 86400000) return { error: "That date has passed." };
  const link = s(form, "link", 400);
  if (kind === "virtual" && link && !/^https?:\/\//i.test(link)) return { error: "The meeting link should start with https://" };
  const contactId = ID.test(s(form, "contactId", 40)) ? s(form, "contactId", 40) : null;
  if (a.assistant) {
    const { bookingProblem } = await import("@/lib/owner-calendar");
    const why = await bookingProblem(f.ownerId, at, 60, await ownerFirstName(f.ownerId));
    if (why) return { error: why };
  }
  const day = await bookStep(a, f.place, f.ownerId, { kind, at, contactId, meetWith: s(form, "meetWith", 120) || null, link: link || null, notes: s(form, "notes", 1000) || null });
  refresh();
  return { ok: `${STEP_KINDS[kind]} saved for ${day}.` };
}

export async function fieldStepStatus(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40), status = s(form, "status", 12);
  if (!ID.test(id) || !["done", "cancelled", "planned"].includes(status)) return;
  const st = await db.query.fieldSteps.findFirst({ where: eq(fieldSteps.id, id) });
  if (!st || !mayWork(a, st.ownerId)) return;
  const sp = st.placeId ? await db.query.cardPlaces.findFirst({ where: eq(cardPlaces.id, st.placeId) }) : null;
  if (sp && (await workProblem(a, sp))) return;
  await db.update(fieldSteps).set({ status, updatedAt: new Date() }).where(eq(fieldSteps.id, id));
  await logActivity({ actorUserId: a.user.id, action: "field.step_status", targetType: "field_step", targetId: id, before: { status: st.status }, after: { status } });
  refresh();
}

/* ───────────── Cards ───────────── */

/**
 * Cards for an organization from the owner's supply. An assistant's request waits for the owner (status planned,
 * requested_by); an owner's own goes straight to Assigned. Never more than what's left (checked in the statement).
 */
export async function fieldRequestCards(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const f = await placeFor(a, s(form, "placeId", 40));
  if (!f) return { error: "That organization isn't in your area." };
  const busy = await workProblem(a, f.place); if (busy) return { error: busy };
  const qty = Number(s(form, "quantity", 6) || DEFAULT_CARDS_PER_ORG);
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return { error: "Enter how many cards." };
  const r = await giveCards(a, f.place, f.ownerId, qty, { batchId: s(form, "batchId", 40), date: s(form, "date", 10), notes: s(form, "notes", 300) || null });
  refresh();
  return r;
}

/** Owner approves (→ Assigned) or declines (→ Canceled) an assistant's card request. Never an assistant. */
export async function decideCardRequest(form: FormData) {
  const a = await actor();
  if (a.assistant) return;
  const id = s(form, "id", 40), yes = s(form, "decision", 10) === "approve";
  if (!ID.test(id)) return;
  const d = await db.query.voucherDistributions.findFirst({ where: eq(voucherDistributions.id, id) });
  if (!d || d.status !== "planned" || !d.requestedBy) return;
  const batch = await db.query.nearestCardBatches.findFirst({ where: (b, { eq: e }) => e(b.id, d.batchId), columns: { distributorId: true } });
  if (!mayWork(a, batch?.distributorId)) return;
  const status = yes ? "assigned" : "cancelled";
  await db.update(voucherDistributions).set({ status, approvedBy: yes ? a.user.id : null, approvedAt: yes ? new Date() : null, updatedAt: new Date() }).where(and(eq(voucherDistributions.id, id), eq(voucherDistributions.status, "planned")));
  await db.insert(voucherDistributionEvents).values({ distributionId: id, actorId: a.user.id, action: yes ? "approved" : "declined", before: { status: "planned" }, after: { status } });
  await logActivity({ actorUserId: a.user.id, action: yes ? "field.cards_approved" : "field.cards_declined", targetType: "voucher_distribution", targetId: id, before: { status: "planned" }, after: { status, quantity: d.quantity } });
  refresh(); revalidatePath("/admin/my-vouchers"); revalidatePath("/admin/cards");
}

/* ───────────── Pop-ups ───────────── */

export async function savePopup(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const id = s(form, "id", 40);
  const existing = ID.test(id) ? await db.query.fieldPopups.findFirst({ where: eq(fieldPopups.id, id) }) : null;
  if (id && (!existing || !mayWork(a, existing.ownerId))) return { error: "That pop-up isn't yours." };
  const name = s(form, "name", 120), street = s(form, "street", 160), state = (s(form, "state", 2) || "TX").toUpperCase(), zip = s(form, "zip", 10);
  const kind = s(form, "kind", 10) === "vendor" ? "vendor" : "ours";
  const date = s(form, "date", 10), start = when(date, s(form, "start", 5)), end = when(date, s(form, "end", 5));
  if (!name) return { error: "Name the pop-up." };
  if (street.length < 5 || !/\d/.test(street)) return { error: "Enter the street address." };
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Enter the 5-digit ZIP code." };
  const city = await findCity(s(form, "city", 80), state);
  if (!city) return { error: "We couldn't find that city. Check the spelling and the state." };
  if (!start || !end || end <= start) return { error: "Enter the date, start time and end time." };
  const src = s(form, "sourceUrl", 400);
  if (src && !/^https?:\/\//i.test(src)) return { error: "The event listing link should start with https://" };
  // Monthly goal for all of Nearest (field.popups_per_month): a full month takes no new pop-ups from assistants.
  if (!existing && a.assistant) {
    const { popupMonthFull } = await import("@/lib/field-goals");
    const m = await popupMonthFull(start);
    if (m.full) return { error: `${m.month} already has its ${m.goal} pop-ups (${m.done} confirmed, ${m.planned} planned). No more are needed that month.` };
  }
  // Whose pop-up: the area it's in, else the person working it.
  const ownerId = existing?.ownerId ?? (a.scope ?? (await areaOwnerFor(city.id, zip)) ?? a.ownerId);
  if (!mayWork(a, ownerId)) return { error: "That address is in another owner's area." };
  const v = {
    name, kind, hostName: s(form, "hostName", 120) || null, street, cityId: city.id, cityName: city.name, state, zip, startsAt: start, endsAt: end,
    details: s(form, "details", 1500) || null, sourceUrl: src || null, contactName: s(form, "contactName", 100) || null, contact: s(form, "contact", 160) || null, notes: s(form, "notes", 1500) || null,
    spaceCost: s(form, "spaceCost", 120) || null, vendorFee: s(form, "vendorFee", 120) || null, ourFee: s(form, "ourFee", 120) || null, bring: s(form, "bring", 600) || null,
    status: ["planned", "confirmed"].includes(s(form, "status", 12)) ? s(form, "status", 12) : existing?.status ?? "planned",
  };
  const paid = (x: string | null) => !!x && !/^(free|\$?0(\.00)?|none|no)$/i.test(x.trim());
  if (a.assistant && v.status === "confirmed" && existing?.status !== "confirmed" && (paid(v.spaceCost) || paid(v.vendorFee))) return { error: `This pop-up costs money — save it as Planned. ${await (await import("@/lib/team")).ownerFirstName(a.ownerId)} confirms it.` };
  if (existing) {
    await db.update(fieldPopups).set({ ...v, updatedAt: new Date() }).where(eq(fieldPopups.id, existing.id));
    await logActivity({ actorUserId: a.user.id, action: "field.popup_changed", targetType: "field_popup", targetId: existing.id, after: { name, at: start, status: v.status } });
  } else {
    const [row] = await db.insert(fieldPopups).values({ ...v, ownerId, createdBy: a.user.id }).returning();
    await logActivity({ actorUserId: a.user.id, action: "field.popup_added", targetType: "field_popup", targetId: row.id, after: { name, at: start, status: v.status } });
    await tellOwner(a, ownerId, `Pop-up booked — ${name}`, `${who(a)} set up "${name}" at ${street}, ${city.name} on ${fmtDate(start)} (${v.status}).`, "/admin/field/popups");
  }
  // Anything that costs money goes to the owner (assistants never pay or agree to a fee).
  const costs = [v.spaceCost && `space: ${v.spaceCost}`, v.vendorFee && `vendor fee: ${v.vendorFee}`].filter(Boolean);
  const free = (x: string | null) => !x || /^(free|\$?0(\.00)?|none|no)$/i.test(x.trim());
  if (a.assistant && (!free(v.spaceCost) || !free(v.vendorFee)) && (!existing || existing.spaceCost !== v.spaceCost || existing.vendorFee !== v.vendorFee))
    await tellOwner(a, ownerId, `Pop-up needs your OK — ${name}`, `${who(a)}: "${name}" costs money (${costs.join(", ")}). Only you agree to or pay a fee.`, "/admin/field/popups");
  refresh(); revalidatePath("/pop-ups", "layout");
  return { ok: existing ? "Pop-up saved." : `Pop-up saved.${v.status === "confirmed" ? " Its public page is live." : " Mark it Confirmed when it's set to show its public page."}` };
}

export async function popupStatus(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40), status = s(form, "status", 12);
  if (!ID.test(id) || !["planned", "confirmed", "done", "cancelled"].includes(status)) return;
  const p = await db.query.fieldPopups.findFirst({ where: eq(fieldPopups.id, id) });
  if (!p || !mayWork(a, p.ownerId)) return;
  if (a.assistant && status === "confirmed" && p.status !== "confirmed" && [p.spaceCost, p.vendorFee].some((x) => !!x && !/^(free|\$?0(\.00)?|none|no)$/i.test(x.trim()))) return; // costs money → owner confirms
  const signupsRaw = s(form, "signups", 5);
  const signups = signupsRaw === "" ? p.signups : Math.max(0, Math.min(9999, Math.round(Number(signupsRaw)) || 0));
  await db.update(fieldPopups).set({ status, signups, updatedAt: new Date() }).where(eq(fieldPopups.id, id));
  await logActivity({ actorUserId: a.user.id, action: "field.popup_status", targetType: "field_popup", targetId: id, before: { status: p.status, signups: p.signups }, after: { status, signups } });
  refresh(); revalidatePath("/pop-ups", "layout");
}

/* ───────────── Professionals ───────────── */

/** Add a professional to the owner's prospects (an assistant is recorded as who entered it), and optionally email the sign-up link. */
export async function teamAddProspect(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const p = { name: s(form, "name", 120), business: s(form, "business", 120), city: s(form, "city", 80), state: (s(form, "state", 2) || "TX").toUpperCase(), category: s(form, "category", 80), email: s(form, "email", 160), phone: s(form, "phone", 30), source: s(form, "source", 60) || "Field team", notes: s(form, "notes", 1000) };
  if (!p.name) return { error: "Enter their name." };
  const send = form.get("send") === "on";
  if (send && !EMAIL.test(p.email)) return { error: "Add their email to send the sign-up link." };
  const c = await checkProspect(p);
  if (c.kind === "no_contact") return { error: "Add an email or phone number." };
  if (c.kind === "suppressed") return { error: "This person asked not to be contacted." };
  if (c.kind === "registered") return { error: "This person already has a Nearest account." };
  if (c.kind === "duplicate") return { error: `Already in Outreach${c.recruiter ? ` with ${c.recruiter}` : ""} (status: ${c.status}).` };
  const [cityId, cat] = await Promise.all([resolvePlace(p.city, p.state), resolveCategory(p.category)]);
  const recruiterId = a.scope ?? ((await areaOwnerFor(cityId)) || a.ownerId);
  const [row] = await db.insert(prospects).values({
    recruiterId, name: p.name, business: p.business || null, city: p.city || null, state: p.state, cityId, category: cat?.name ?? (p.category || null), categoryId: cat?.id ?? null,
    email: p.email || null, emailNorm: normEmail(p.email), phone: p.phone || null, phoneNorm: normPhone(p.phone), source: p.source, notes: p.notes || null,
    status: send ? "link_sent" : "approved", enteredBy: a.assistant ? a.user.id : null, entryMethod: a.assistant ? "manual" : null, linkSentAt: send ? new Date() : null,
  }).returning();
  await logProspect(row.id, "added", `Added by ${who(a)} (field team)`, a.user.id);
  if (send) {
    await emailSignupLink(a, recruiterId, p.email, p.name);
    await logProspect(row.id, "link_sent", `Sign-up link emailed by ${who(a)}`, a.user.id);
  }
  await logActivity({ actorUserId: a.user.id, action: "field.prospect_added", targetType: "prospect", targetId: row.id, after: { name: p.name, city: p.city, sent: send } });
  refresh(); revalidatePath("/admin/outreach");
  return { ok: send ? `${p.name} added and the sign-up link was emailed.` : `${p.name} added.` };
}

async function emailSignupLink(a: FieldActor, ownerId: string, to: string, name: string) {
  const { partners } = await import("@/lib/partner");
  const code = (await partners()).find((x) => x.userId === ownerId)?.code;
  const url = `${APP()}/pro/sign-up${code ? `?ref=${encodeURIComponent(code)}` : ""}`;
  await sendEmail({
    to, subject: "Your invitation to join Nearest", eyebrow: "Nearest for professionals", heading: `${name.split(" ")[0]}, here's your link to join Nearest.`,
    lines: ["Nearest is a booking platform where verified students book verified beauty professionals.", "Joining is free — create your account, set up your profile and services, and submit it for review.", `${who(a)} from Nearest sent you this link. Just reply to this email with any questions.`],
    button: { label: "Create my professional account", url }, replyTo: a.user.email ?? undefined,
  }).catch(() => undefined);
  return url;
}

/** Email the sign-up link to a prospect already in Outreach (the owner's own). */
export async function teamSendLink(form: FormData) {
  const a = await actor();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const p = await db.query.prospects.findFirst({ where: eq(prospects.id, id) });
  if (!p || !p.email || !mayWork(a, p.recruiterId) || (a.assistant && p.enteredBy !== a.user.id)) return;
  await emailSignupLink(a, p.recruiterId!, p.email, p.name);
  await db.update(prospects).set({ status: ["approved", "contacted", "conversation", "interested", "scheduled", "no_response"].includes(p.status) ? "link_sent" : p.status, linkSentAt: new Date(), updatedAt: new Date() }).where(eq(prospects.id, id));
  await logProspect(id, "link_sent", `Sign-up link emailed by ${who(a)}`, a.user.id);
  refresh(); revalidatePath("/admin/outreach");
}

/** A note / call / email on a prospect (goes on their Outreach timeline). */
export async function teamProspectNote(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const id = s(form, "id", 40);
  const p = ID.test(id) ? await db.query.prospects.findFirst({ where: eq(prospects.id, id) }) : null;
  if (!p || !mayWork(a, p.recruiterId) || (a.assistant && p.enteredBy !== a.user.id)) return { error: "That prospect isn't yours." };
  const kind = TOUCH_KINDS[s(form, "kind", 10)] ? s(form, "kind", 10) : "note";
  const text = s(form, "summary", 1000);
  if (!text) return { error: "Write what happened." };
  await logProspect(id, "note", `${TOUCH_KINDS[kind]} — ${text} (${who(a)})`, a.user.id);
  await db.update(prospects).set({ lastContactAt: kind === "note" ? p.lastContactAt : new Date(), updatedAt: new Date() }).where(eq(prospects.id, id));
  refresh(); revalidatePath("/admin/outreach");
  return { ok: "Saved." };
}

/* ───────────── Ads ───────────── */

export async function saveAdDraft(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const id = s(form, "id", 40);
  const existing = ID.test(id) ? await db.query.adDrafts.findFirst({ where: eq(adDrafts.id, id) }) : null;
  if (id && (!existing || !mayWork(a, existing.ownerId))) return { error: "That ad isn't yours." };
  if (existing && a.assistant && ["approved", "launched"].includes(existing.status)) return { error: `This ad is already approved — ask ${await (await import("@/lib/team")).ownerFirstName(a.ownerId)} to make changes.` };
  const platform = ["facebook", "instagram", "tiktok", "google"].includes(s(form, "platform", 20)) ? s(form, "platform", 20) : "";
  const name = s(form, "name", 120);
  if (!platform) return { error: "Choose the platform." };
  if (!name) return { error: "Name the campaign." };
  const budget = s(form, "budget", 10);
  const budgetCents = budget ? Math.round(Number(budget) * 100) : null;
  if (budgetCents !== null && !(budgetCents > 0 && budgetCents <= 10000000)) return { error: "Check the budget." };
  const link = s(form, "link", 500), creative = s(form, "creative", 500);
  if ((link && !/^https?:\/\//i.test(link)) || (creative && !/^https?:\/\//i.test(creative))) return { error: "Links should start with https://" };
  const submit = s(form, "intent", 10) === "submit";
  const v = {
    platform, name, goal: s(form, "goal", 200) || null, audience: s(form, "audience", 1000) || null, budgetCents, budgetKind: s(form, "budgetKind", 10) === "total" ? "total" : "daily",
    startsOn: /^\d{4}-\d{2}-\d{2}$/.test(s(form, "startsOn", 10)) ? s(form, "startsOn", 10) : null, endsOn: /^\d{4}-\d{2}-\d{2}$/.test(s(form, "endsOn", 10)) ? s(form, "endsOn", 10) : null,
    headline: s(form, "headline", 200) || null, primaryText: s(form, "primaryText", 2000) || null, link: link || null, creative: creative || null, notes: s(form, "notes", 1000) || null,
    status: submit ? "submitted" : existing?.status === "changes" ? "changes" : existing?.status ?? "draft",
  };
  const ownerId = existing?.ownerId ?? a.ownerId;
  let rowId = existing?.id;
  if (existing) await db.update(adDrafts).set({ ...v, updatedAt: new Date() }).where(eq(adDrafts.id, existing.id));
  else rowId = (await db.insert(adDrafts).values({ ...v, ownerId, createdBy: a.user.id }).returning())[0].id;
  await logActivity({ actorUserId: a.user.id, action: submit ? "field.ad_submitted" : "field.ad_saved", targetType: "ad_draft", targetId: rowId!, after: { name, platform, status: v.status } });
  if (submit) await tellOwner(a, ownerId, `Ad ready for approval — ${name}`, `${who(a)} prepared a ${platform} ad "${name}". Review and approve it in Field team → Ads.`, "/admin/field/ads");
  refresh();
  return { ok: submit ? "Sent for approval." : "Draft saved." };
}

/** Owner: approve, ask for changes, or mark launched (after setting it up and paying in the ad platform). */
export async function reviewAdDraft(form: FormData) {
  const a = await actor();
  if (a.assistant) return;
  const id = s(form, "id", 40), decision = s(form, "decision", 12);
  if (!ID.test(id) || !["approved", "changes", "launched"].includes(decision)) return;
  const d = await db.query.adDrafts.findFirst({ where: eq(adDrafts.id, id) });
  if (!d || !mayWork(a, d.ownerId)) return;
  await db.update(adDrafts).set({ status: decision, reviewNote: s(form, "note", 1000) || d.reviewNote, reviewedBy: a.user.id, reviewedAt: new Date(), updatedAt: new Date() }).where(eq(adDrafts.id, id));
  await logActivity({ actorUserId: a.user.id, action: `field.ad_${decision}`, targetType: "ad_draft", targetId: id, before: { status: d.status }, after: { status: decision } });
  refresh();
}

/** Ad spend from the platform's own numbers (for cost per vote). Owners and their assistants. */
export async function fieldAddSpend(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const platform = ["facebook", "instagram", "tiktok", "google", "other"].includes(s(form, "platform", 20)) ? s(form, "platform", 20) : "";
  const campaign = s(form, "campaign", 120);
  const amountCents = Math.round(Number(s(form, "amount", 12)) * 100);
  const fromDay = s(form, "fromDay", 10), toDay = s(form, "toDay", 10);
  if (!platform) return { error: "Choose the platform." };
  if (!campaign) return { error: "Enter the campaign name exactly as in the ad link (utm_campaign)." };
  if (!(amountCents > 0)) return { error: "Enter what was spent." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDay) || !/^\d{4}-\d{2}-\d{2}$/.test(toDay) || toDay < fromDay) return { error: "Enter the dates the spend covers." };
  const [r] = await db.insert(adSpend).values({ platform, campaign, amountCents, fromDay, toDay, createdBy: a.user.id }).returning();
  await logActivity({ actorUserId: a.user.id, action: "live.spend_added", targetType: "ad_spend", targetId: r.id, after: { platform, campaign, amountCents, fromDay, toDay } });
  refresh(); revalidatePath("/admin/live");
  return { ok: "Spend saved." };
}

/** Ad tracking IDs (site-wide) — the main owner or the main owner's assistant. */
export async function saveTrackingIds(_: FormState, form: FormData): Promise<FormState> {
  const a = await actor();
  const { mainOwnerId } = await import("@/lib/partner");
  if (a.ownerId !== (await mainOwnerId())) return { error: "Only the main owner's team can change the tracking IDs." };
  const changes: Record<string, string> = {};
  for (const f of TRACKING_FIELDS) {
    const v = s(form, f.key, 60);
    if (v && !f.re.test(v)) return { error: `${f.label} doesn't look right (${f.hint}).` };
    changes[f.key] = v;
  }
  for (const [key, id] of Object.entries(changes)) {
    const value = { id };
    await db.insert(platformSettings).values({ key, value, updatedBy: a.user.id }).onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedBy: a.user.id, updatedAt: new Date() } });
  }
  await logActivity({ actorUserId: a.user.id, action: "field.tracking_saved", targetType: "setting", targetId: "tracking", after: changes });
  refresh(); revalidatePath("/vote"); revalidatePath("/admin/live");
  return { ok: "Tracking saved. It's on the voting page now (after a visitor allows ad measurement)." };
}

/* ───────────── Assistants (owners only) ───────────── */

async function ownerOnly() {
  const a = await actor();
  if (a.assistant) throw new Error("Only an owner can do this.");
  return a;
}

export async function inviteTeamAssistant(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const name = s(form, "name", 80), email = s(form, "email", 160).toLowerCase();
  if (!name) return { error: "Enter your assistant's name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email." };
  if (email === a.user.email?.toLowerCase()) return { error: "That's your own email — your assistant needs their own." };
  const taken = await db.query.users.findFirst({ where: eq(users.email, email), columns: { accountType: true } });
  if (taken && taken.accountType !== "staff") return { error: "That email already has a student or professional account. Use a different email (for example a @usenearest.com address)." };
  const mine = await db.select().from(teamAssistants).where(and(eq(teamAssistants.ownerId, a.user.id), inArray(teamAssistants.status, ["invited", "active"])));
  if (mine.some((x) => x.email === email)) return { error: "You already added this email." };
  if (mine.length >= MAX_TEAM_ASSISTANTS) return { error: `You can have up to ${MAX_TEAM_ASSISTANTS} assistants. Remove one first.` };
  const token = newTeamToken();
  const [row] = await db.insert(teamAssistants).values({ ownerId: a.user.id, name, email, token, inviteExpiresAt: new Date(Date.now() + TEAM_INVITE_DAYS * 86400000) }).returning();
  await emailTeamInvite(email, name, who(a), token);
  await logActivity({ actorUserId: a.user.id, action: "team.assistant_invited", targetType: "team_assistant", targetId: row.id, after: { name, email } });
  refresh();
  return { ok: `Invitation sent to ${email}.` };
}

async function emailTeamInvite(to: string, name: string, owner: string, token: string) {
  await sendEmail({
    to, subject: `${owner} invited you to Nearest's field team`, eyebrow: "Field team invitation", heading: `Welcome to the Nearest field team, ${name.split(" ")[0]}.`,
    lines: [`${owner} added you as their assistant on Nearest.`, "You'll create your own login to work their outreach: organizations, calls and emails, meetings and card drop-offs, pop-up events, professional sign-ups, ad prep and the live vote map.", `This link works for ${TEAM_INVITE_DAYS} days.`],
    button: { label: "Accept and create my login", url: `${APP()}/outreach/join/${token}` },
  }).catch(() => undefined);
}

export async function resendTeamAssistant(form: FormData) {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const token = newTeamToken();
  const [row] = await db.update(teamAssistants).set({ token, inviteExpiresAt: new Date(Date.now() + TEAM_INVITE_DAYS * 86400000) })
    .where(and(eq(teamAssistants.id, id), a.scope ? eq(teamAssistants.ownerId, a.user.id) : sql`true`, eq(teamAssistants.status, "invited"))).returning();
  if (row) {
    await emailTeamInvite(row.email, row.name, who(a), token);
    await logActivity({ actorUserId: a.user.id, action: "team.assistant_resent", targetType: "team_assistant", targetId: id });
  }
  refresh();
}

export async function removeTeamAssistant(form: FormData) {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const [row] = await db.update(teamAssistants).set({ status: "removed", removedAt: new Date() })
    .where(and(eq(teamAssistants.id, id), a.scope ? eq(teamAssistants.ownerId, a.user.id) : sql`true`)).returning();
  if (row) await logActivity({ actorUserId: a.user.id, action: "team.assistant_removed", targetType: "team_assistant", targetId: id, after: { name: row.name, email: row.email } });
  refresh();
}

/* ───────────── Work check (2026-12-03, owner) ───────────── */

/** Set (or change) an assistant's work check: date + time (Central) and the minimum logged work in hours. */
export async function setWorkCheck(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  const at = when(s(form, "date", 10), s(form, "time", 5) || "00:00");
  const hours = Number(s(form, "hours", 6));
  if (!ID.test(id) || !at) return { error: "Pick the day and time." };
  if (!Number.isFinite(hours) || hours <= 0 || hours > 200) return { error: "Type the minimum hours (for example 2)." };
  if (at.getTime() < Date.now() - 60_000) return { error: "Pick a day and time that hasn't passed yet." };
  const [row] = await db.update(teamAssistants).set({ checkAt: at, checkMinMinutes: Math.round(hours * 60), checkStatus: "scheduled" })
    .where(and(eq(teamAssistants.id, id), eq(teamAssistants.status, "active"), a.scope ? eq(teamAssistants.ownerId, a.user.id) : sql`true`)).returning();
  if (!row) return { error: "Assistant not found." };
  await logActivity({ actorUserId: a.user.id, action: "team.work_check_set", targetType: "team_assistant", targetId: id, after: { name: row.name, at: at.toISOString(), minMinutes: row.checkMinMinutes } });
  refresh();
  return { ok: `Work check set for ${fmtDate(at)}.` };
}

export async function cancelWorkCheck(form: FormData) {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const [row] = await db.update(teamAssistants).set({ checkStatus: "cancelled" })
    .where(and(eq(teamAssistants.id, id), eq(teamAssistants.checkStatus, "scheduled"), a.scope ? eq(teamAssistants.ownerId, a.user.id) : sql`true`)).returning();
  if (row) await logActivity({ actorUserId: a.user.id, action: "team.work_check_cancelled", targetType: "team_assistant", targetId: id, after: { name: row.name } });
  refresh();
}

/** Undo an ended assistant: access comes back, the saved notice and logged time stay in the record. */
export async function restoreTeamAssistant(form: FormData) {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  if (!ID.test(id)) return;
  const [row] = await db.update(teamAssistants).set({ status: "active", checkStatus: "cancelled" })
    .where(and(eq(teamAssistants.id, id), eq(teamAssistants.status, "ended"), a.scope ? eq(teamAssistants.ownerId, a.user.id) : sql`true`)).returning();
  if (row) await logActivity({ actorUserId: a.user.id, action: "team.assistant_restored", targetType: "team_assistant", targetId: id, before: { endedAt: row.endedAt, endedMinutes: row.endedMinutes }, after: { name: row.name } });
  refresh();
}

/* ───────────── Areas (main owner only) ───────────── */

async function mainOnly() {
  const a = await actor();
  if (!a.main) throw new Error("Only the main owner can change areas.");
  return a;
}

export async function applyAreaSplit(_: FormState, form: FormData): Promise<FormState> {
  const a = await mainOnly();
  const north = s(form, "north", 40), south = s(form, "south", 40), east = s(form, "east", 40);
  if (![north, south, east].every((x) => ID.test(x))) return { error: "Choose who has North, South and East." };
  const r = await applyStartingSplit({ north, south, east }, a.user.id);
  await logActivity({ actorUserId: a.user.id, action: "areas.split_applied", targetType: "areas", targetId: "dfw", after: { north, south, east, ...r } });
  refresh();
  return { ok: `Areas set: ${r.cities} cities and ${r.zips} Dallas ZIP codes.` };
}

export async function setCityArea(form: FormData) {
  const a = await mainOnly();
  const cityId = Number(s(form, "cityId", 10)), ownerId = s(form, "ownerId", 40);
  if (!Number.isInteger(cityId) || cityId < 1) return;
  const before = await db.query.areaCities.findFirst({ where: eq(areaCities.cityId, cityId) });
  const { sameNameCityIds } = await import("@/lib/areas");
  for (const id of await sameNameCityIds(cityId)) { // every record of the same city moves together
    if (!ownerId) await db.delete(areaCities).where(eq(areaCities.cityId, id));
    else if (ID.test(ownerId)) await db.insert(areaCities).values({ cityId: id, ownerId, updatedBy: a.user.id }).onConflictDoUpdate({ target: areaCities.cityId, set: { ownerId, updatedBy: a.user.id, updatedAt: new Date() } });
  }
  await logActivity({ actorUserId: a.user.id, action: "areas.city", targetType: "city", targetId: String(cityId), before: { ownerId: before?.ownerId ?? null }, after: { ownerId: ownerId || null } });
  refresh();
}

export async function setZipArea(_: FormState, form: FormData): Promise<FormState> {
  const a = await mainOnly();
  const zips = s(form, "zips", 2000).split(/[\s,]+/).filter(Boolean);
  const ownerId = s(form, "ownerId", 40);
  if (!zips.length || !zips.every((z) => /^\d{5}$/.test(z))) return { error: "Enter 5-digit ZIP codes, separated by spaces or commas." };
  if (ownerId && !ID.test(ownerId)) return { error: "Choose who." };
  const cityId = s(form, "city", 80) ? (await findCity(s(form, "city", 80), "TX"))?.id ?? null : null;
  for (const zip of zips) {
    if (!ownerId) await db.delete(areaZips).where(eq(areaZips.zip, zip));
    else await db.insert(areaZips).values({ zip, ownerId, cityId, updatedBy: a.user.id }).onConflictDoUpdate({ target: areaZips.zip, set: { ownerId, ...(cityId ? { cityId } : {}), updatedBy: a.user.id, updatedAt: new Date() } });
  }
  await logActivity({ actorUserId: a.user.id, action: "areas.zips", targetType: "zip", targetId: zips.join(","), after: { ownerId: ownerId || null } });
  refresh();
  return { ok: ownerId ? `${zips.length} ZIP code${zips.length === 1 ? "" : "s"} saved.` : `${zips.length} ZIP code${zips.length === 1 ? "" : "s"} removed (they follow their city again).` };
}

/* ───────────── Assistant logins & signing (owners only, 2026-11-23) ───────────── */

const words = ["North", "Field", "Bloom", "Glow", "Studio", "Velvet", "Rose", "Grace", "Shine", "Polish"];
function makePassword() {
  const r = (n: number) => Math.floor(Math.random() * n);
  return `${words[r(words.length)]}-${words[r(words.length)]}-${1000 + r(9000)}!`;
}

/** Create an assistant's login with a password the owner sets (or one made for them) — ready right away. */
export async function createAssistantLogin(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const name = s(form, "name", 80), email = s(form, "email", 160).toLowerCase();
  const legalName = s(form, "legalName", 120), title = s(form, "title", 120);
  let password = String(form.get("password") ?? "").trim();
  if (!name) return { error: "Enter the name she goes by." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email." };
  if (password && password.length < 10) return { error: "Use at least 10 characters for the password, or leave it empty and one is made for you." };
  if (password.length > 128) return { error: "That password is too long." };
  if (!password) password = makePassword();
  const taken = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (taken && taken.accountType !== "staff") return { error: "That email already has a student or professional account. Use a different email." };
  // A shared inbox (e.g. info@usenearest.com) is fine — but never an owner's or staff member's own admin login (setting a password here would replace theirs).
  if (taken && (await db.query.adminMembers.findFirst({ where: eq(adminMembers.userId, taken.id) }))) return { error: "That email is an owner or staff login. Use a different email." };
  const mine = await db.select().from(teamAssistants).where(and(eq(teamAssistants.ownerId, a.user.id), inArray(teamAssistants.status, ["invited", "active"])));
  if (mine.some((x) => x.email === email)) return { error: "You already added this email." };
  if (mine.length >= MAX_TEAM_ASSISTANTS) return { error: `You can have up to ${MAX_TEAM_ASSISTANTS} assistants. Remove one first.` };
  const { clerkClient } = await import("@clerk/nextjs/server");
  const clerk = await clerkClient();
  const [first, ...rest] = (legalName || name).split(" ");
  let clerkId: string;
  try {
    const found = await clerk.users.getUserList({ emailAddress: [email] });
    if (found.data[0]) {
      clerkId = found.data[0].id;
      await clerk.users.updateUser(clerkId, { password, skipPasswordChecks: true });
    } else {
      const cu = await clerk.users.createUser({ emailAddress: [email], password, skipPasswordChecks: true, firstName: first, lastName: rest.join(" ") || undefined, unsafeMetadata: { door: "team" } });
      clerkId = cu.id;
    }
  } catch (e) {
    console.error("create assistant login", e);
    return { error: "We couldn't create the sign-in. Try a different password, or use Email her a link instead." };
  }
  let u = taken ?? (await db.query.users.findFirst({ where: eq(users.clerkUserId, clerkId) }));
  if (!u) [u] = await db.insert(users).values({ clerkUserId: clerkId, accountType: "staff", firstName: first, lastName: rest.join(" ") || null, email, emailVerifiedAt: new Date() }).returning();
  else await db.update(users).set({ clerkUserId: clerkId, emailVerifiedAt: u.emailVerifiedAt ?? new Date(), updatedAt: new Date() }).where(eq(users.id, u.id));
  const [row] = await db.insert(teamAssistants).values({ ownerId: a.user.id, name, email, token: newTeamToken(), status: "active", userId: u.id, acceptedAt: new Date(), inviteExpiresAt: new Date(),
    legalName: legalName || null, title: title || null, canSign: form.get("canSign") === "on" }).returning();
  await logActivity({ actorUserId: a.user.id, action: "team.assistant_login_created", targetType: "team_assistant", targetId: row.id, after: { name, email, legalName, title, canSign: row.canSign } });
  refresh();
  if (form.get("sendEmail") === "on") {
    await emailLogin(email, name, password, a.user.firstName);
    return { ok: `Login ready and emailed to ${email}. Password: ${password} (shown once).` };
  }
  return { ok: `Login ready. Email: ${email} · Password: ${password} — give her these, she signs in at usenearest.com/sign-in. (Shown once.)` };
}

/** Email an assistant her sign-in details (only when the owner ticks "Email it to her"). */
async function emailLogin(to: string, name: string, password: string, owner: string | null) {
  const url = `${process.env.APP_URL || "https://usenearest.com"}/sign-in`;
  await sendEmail({ to, subject: "Your Nearest Field team login", eyebrow: "Nearest Field team", heading: `Welcome, ${name}!`,
    lines: [`${owner ?? "Avy"} set up your Nearest Field team login.`, `Email: ${to}`, `Password: ${password}`, "Sign in with the button below. You'll land on Today, where your tasks are. You can change your password anytime with Forgot password on the sign-in page."],
    button: { label: "Sign in", url } }).catch(() => undefined);
}

export async function resetAssistantPassword(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  const row = ID.test(id) ? await db.query.teamAssistants.findFirst({ where: eq(teamAssistants.id, id) }) : null;
  if (!row || row.status !== "active" || !row.userId || (a.scope && row.ownerId !== a.user.id)) return { error: "Not found." };
  let password = String(form.get("password") ?? "").trim();
  if (password && password.length < 10) return { error: "Use at least 10 characters." };
  if (!password) password = makePassword();
  const u = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
  try { const { clerkClient } = await import("@clerk/nextjs/server"); await (await clerkClient()).users.updateUser(u!.clerkUserId, { password, skipPasswordChecks: true }); }
  catch (e) { console.error("reset assistant password", e); return { error: "We couldn't change the password. Try a different one." }; }
  await logActivity({ actorUserId: a.user.id, action: "team.assistant_password_reset", targetType: "team_assistant", targetId: row.id, after: { emailed: form.get("sendEmail") === "on" } });
  if (form.get("sendEmail") === "on") {
    await emailLogin(row.email, row.name, password, a.user.firstName);
    return { ok: `New password emailed to ${row.email}: ${password} (shown once).` };
  }
  return { ok: `New password for ${row.email}: ${password} (shown once).` };
}

/** Signing for Nearest: legal name + department, and the owner's switch. */
export async function saveAssistantSigner(_: FormState, form: FormData): Promise<FormState> {
  const a = await ownerOnly();
  const id = s(form, "id", 40);
  const row = ID.test(id) ? await db.query.teamAssistants.findFirst({ where: eq(teamAssistants.id, id) }) : null;
  if (!row || (a.scope && row.ownerId !== a.user.id)) return { error: "Not found." };
  const legalName = s(form, "legalName", 120), title = s(form, "title", 120), canSign = form.get("canSign") === "on";
  if (canSign && (!legalName || !title)) return { error: "Add her legal name and department to let her sign." };
  await db.update(teamAssistants).set({ legalName: legalName || null, title: title || null, canSign }).where(eq(teamAssistants.id, row.id));
  await logActivity({ actorUserId: a.user.id, action: "team.assistant_signer", targetType: "team_assistant", targetId: row.id, before: { legalName: row.legalName, title: row.title, canSign: row.canSign }, after: { legalName, title, canSign } });
  refresh();
  return { ok: canSign ? `${legalName} can sign agreements for Nearest.` : "Saved — she can't sign agreements." };
}
