"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db, coCampaigns, coEmployees, coBusinesses, coImports, coCorrections, coFollowUps, coPromotions, coDeliveries, coScripts, coScriptVersions, communitySupporters } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import type { FormState } from "@/components/ActionForm";
import { newAccessCode, hashCode, endSessions, openOwnerSession, encryptCode, decryptCode } from "@/lib/co/auth";
import { cookies } from "next/headers";
import { currentCampaign, employeesFor } from "@/lib/co/admin";
import { parseCsv, guessMapping, commitImport } from "@/lib/co/import";
import { assignTo, divideEvenly, reassignIncomplete, moveBusinesses, claimArea, fillSavedAreas } from "@/lib/co/assign";
import { areaBoard, REGIONS, regionLabel, regionToken, areaText, areasFromForm, areaClash, placesCond, placesForClaims, type RegionId } from "@/lib/co/areas";
import { SCRIPT_SECTIONS, CAMPAIGN_STATUS, DELIVERY, REMOVAL, IMPORT_FIELDS, normPhone, prettyPhone } from "@/lib/co/constants";
import { chicagoToUtc } from "@/lib/time";

/** Campaign Outreach CRM — every admin write. Each checks the admin session and is written to the activity log. */
const t = (form: FormData, k: string, max = 500) => String(form.get(k) ?? "").trim().slice(0, max);
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const done = () => revalidatePath("/admin/co", "layout");
async function admin() { return (await requireAdmin()).user; }
const log = (actor: string, action: string, targetType: string, targetId: string, after?: unknown, before?: unknown) =>
  logActivity({ actorUserId: actor, action: `co.${action}`, targetType, targetId, after, before });

/* ─── Campaigns ─── */
export async function saveCampaign(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const name = t(form, "name", 120);
  if (!name) return { error: "Give the campaign a name." };
  const vals = {
    name, subtitle: t(form, "subtitle", 160) || null, description: t(form, "description", 4000) || null, objectives: t(form, "objectives", 4000) || null,
    instructions: t(form, "instructions", 8000) || null, requirements: t(form, "requirements", 4000) || null,
    talkingPoints: t(form, "talkingPoints", 8000).split("\n").map((s) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean),
    startsOn: day(t(form, "startsOn", 10)), endsOn: day(t(form, "endsOn", 10)),
    scriptId: uuid(t(form, "scriptId", 40)) ? t(form, "scriptId", 40) : null, updatedAt: new Date(),
  };
  if (vals.startsOn && vals.endsOn && vals.endsOn < vals.startsOn) return { error: "The end date is before the start date." };
  if (id) {
    const before = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, id) });
    if (!before) return { error: "Campaign not found." };
    await db.update(coCampaigns).set(vals).where(eq(coCampaigns.id, id));
    await log(u.id, "campaign_saved", "co_campaign", id, vals, before);
  } else {
    const [c] = await db.insert(coCampaigns).values({ ...vals, status: "draft", createdBy: u.id }).returning({ id: coCampaigns.id });
    await log(u.id, "campaign_created", "co_campaign", c.id, vals);
    done(); redirect(`/admin/co/campaigns?c=${c.id}&saved=1`);
  }
  done();
  return { ok: "Saved." };
}

export async function setCampaignStatus(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40); const status = t(form, "status", 20);
  if (!CAMPAIGN_STATUS[status]) return;
  const before = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, id) });
  if (!before) return;
  await db.update(coCampaigns).set({ status, updatedAt: new Date() }).where(eq(coCampaigns.id, id));
  await log(u.id, "campaign_status", "co_campaign", id, { status }, { status: before.status });
  done();
}

export async function saveAssignmentRules(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "campaignId", 40);
  const trialLimit = Math.max(1, Math.min(1000, parseInt(t(form, "trialLimit", 5), 10) || 50));
  const daily = t(form, "dailyLimit", 5); const dailyLimit = daily ? Math.max(1, Math.min(2000, parseInt(daily, 10) || 0)) || null : null;
  const vals = { trialMode: form.get("trialMode") === "1", trialLimit, dailyLimit, assignmentsPaused: form.get("assignmentsPaused") === "1", updatedAt: new Date() };
  await db.update(coCampaigns).set(vals).where(eq(coCampaigns.id, id));
  await log(u.id, "assignment_rules", "co_campaign", id, vals);
  done();
  return { ok: "Saved." };
}

/* ─── Employees ─── */
export async function createEmployee(_: FormState, form: FormData): Promise<FormState & { code?: string }> {
  const u = await admin();
  const firstName = t(form, "firstName", 60); const lastName = t(form, "lastName", 60);
  if (!firstName || !lastName) return { error: "Add a first and last name." };
  const campaignId = t(form, "campaignId", 40);
  const tz = t(form, "timeZone", 60) || "America/Chicago";
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { return { error: "That time zone isn't recognized (example: America/Chicago, Asia/Manila)." }; }
  const exp = day(t(form, "codeExpires", 10));
  const [{ n }] = (await db.execute(sql`select coalesce(max(substring(employee_no from 2)::int), 0) n from co_employees where employee_no ~ '^E[0-9]+$'`)).rows as { n: number }[];
  const employeeNo = `E${String(Number(n) + 1).padStart(2, "0")}`;
  const areas = areasFromForm(form);
  const clash = uuid(campaignId) ? await areaClash(campaignId, null, areas, await employeesFor(campaignId)) : null;
  if (clash) return { error: clash };
  const code = await newAccessCode();
  const [e] = await db.insert(coEmployees).values({
    employeeNo, firstName, lastName, country: t(form, "country", 60) || null, timeZone: tz, campaignId: uuid(campaignId) ? campaignId : null,
    cities: areas, startsOn: day(t(form, "startsOn", 10)), endsOn: day(t(form, "endsOn", 10)),
    trialStatus: "in_trial", status: "active", codeHash: hashCode(code), codeEnc: encryptCode(code), codeIssuedAt: new Date(), codeExpiresAt: exp ? chicagoToUtc(exp, "23:59") : null, createdBy: u.id,
  }).returning({ id: coEmployees.id });
  await log(u.id, "employee_created", "co_employee", e.id, { employeeNo, firstName, lastName });
  const filled = areas.length ? await fillSavedAreas(e.id) : 0; // saved areas fill themselves (owner, 2026-12-21)
  done();
  return { ok: `${firstName} ${lastName} (${employeeNo}) was created.${filled ? ` ${filled} businesses from their areas were added to their list.` : ""}`, code };
}

/** Show an employee's access number again so it can be copied and resent (owner, 2026-12-21). Logged every time. */
export async function revealAccessCode(id: string): Promise<{ code?: string; no?: string; error?: string }> {
  const u = await admin();
  if (!uuid(id)) return { error: "Employee not found." };
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id), columns: { codeEnc: true, codeHash: true, employeeNo: true } });
  if (!e) return { error: "Employee not found." };
  const code = decryptCode(e.codeEnc);
  if (!code || hashCode(code) !== e.codeHash) return { error: "This number was made before numbers could be shown again. Tap Reset access number to make a new one — it will show here from then on." };
  await log(u.id, "access_code_viewed", "co_employee", id, { employeeNo: e.employeeNo });
  return { code, no: e.employeeNo };
}

export async function updateEmployee(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const tz = t(form, "timeZone", 60) || "America/Chicago";
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { return { error: "That time zone isn't recognized." }; }
  const exp = t(form, "codeExpires", 10);
  const vals = {
    firstName: t(form, "firstName", 60), lastName: t(form, "lastName", 60), country: t(form, "country", 60) || null, timeZone: tz,
    campaignId: uuid(t(form, "campaignId", 40)) ? t(form, "campaignId", 40) : null,
    cities: areasFromForm(form),
    startsOn: day(t(form, "startsOn", 10)), endsOn: day(t(form, "endsOn", 10)), codeExpiresAt: day(exp) ? chicagoToUtc(exp, "23:59") : null,
  };
  if (!vals.firstName || !vals.lastName) return { error: "Add a first and last name." };
  const clash = vals.campaignId ? await areaClash(vals.campaignId, id, vals.cities, await employeesFor(vals.campaignId)) : null;
  if (clash) return { error: clash };
  await db.update(coEmployees).set(vals).where(eq(coEmployees.id, id));
  await log(u.id, "employee_saved", "co_employee", id, vals);
  const filled = await fillSavedAreas(id); // saved areas fill themselves (owner, 2026-12-21)
  done();
  return { ok: `Saved.${filled ? ` ${filled} businesses from their areas were added to their list.` : ""}` };
}

export async function resetEmployeeCode(_: FormState, form: FormData): Promise<FormState & { code?: string }> {
  const u = await admin();
  const id = t(form, "id", 40);
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) return { error: "Employee not found." };
  const code = await newAccessCode();
  await db.update(coEmployees).set({ codeHash: hashCode(code), codeEnc: encryptCode(code), codeIssuedAt: new Date() }).where(eq(coEmployees.id, id));
  const ended = await endSessions(id, "code_reset");
  await log(u.id, "employee_code_reset", "co_employee", id, { sessionsEnded: ended });
  done();
  return { ok: `New access number for ${e.firstName}. Their old number no longer works${ended ? " and they were signed out" : ""}.`, code };
}

/** active | suspended | revoked; anything but active also signs them out. */
export async function setEmployeeStatus(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40); const status = t(form, "status", 20);
  if (!["active", "suspended", "revoked"].includes(status)) return;
  const before = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!before) return;
  await db.update(coEmployees).set({ status, ...(status === "active" && before.trialStatus === "ended" ? { trialStatus: "approved" } : {}) }).where(eq(coEmployees.id, id));
  if (status !== "active") await endSessions(id, status === "revoked" ? "revoked" : "admin");
  await log(u.id, "employee_status", "co_employee", id, { status }, { status: before.status });
  done();
}

export async function endEmployeeSessions(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40);
  const n = await endSessions(id, "admin");
  await log(u.id, "employee_sessions_ended", "co_employee", id, { sessions: n });
  done();
}

export async function saveTrialReview(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const q = t(form, "noteQuality", 20);
  await db.update(coEmployees).set({ reviewNotes: t(form, "reviewNotes", 4000) || null, noteQuality: ["good", "fair", "needs_work"].includes(q) ? q : null }).where(eq(coEmployees.id, id));
  await log(u.id, "employee_review", "co_employee", id, { noteQuality: q });
  done();
  return { ok: "Review saved." };
}

/** approve | extend | release | pause | end — nothing is released unless the admin asks. */
export async function trialAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40); const act = t(form, "act", 20);
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) return { error: "Employee not found." };
  const count = Math.max(0, Math.min(2000, parseInt(t(form, "count", 5), 10) || 0));
  let msg = "";
  if (act === "approve") { await db.update(coEmployees).set({ trialStatus: "approved" }).where(eq(coEmployees.id, id)); msg = "Trial approved. No new businesses were released — use Release additional assignments when you're ready."; }
  else if (act === "extend") {
    await db.update(coEmployees).set({ trialStatus: "extended" }).where(eq(coEmployees.id, id));
    const got = count && e.campaignId ? await assignTo(e.campaignId, id, count, await claimArea(e.campaignId, e.cities)) : 0;
    msg = `Trial extended${got ? ` and ${got} more businesses released` : ""}.`;
  } else if (act === "release") {
    if (!e.campaignId) return { error: "This employee has no campaign." };
    if (!count) return { error: "How many businesses should be released?" };
    // Only from their own areas when they have some — never from another employee's area (owner, 2026-12-21).
    const got = await assignTo(e.campaignId, id, count, await claimArea(e.campaignId, e.cities));
    msg = got ? `${got} more businesses released to ${e.firstName}.` : "No businesses were released (none available, or today's limit is reached).";
  } else if (act === "pause") { await db.update(coEmployees).set({ status: "suspended" }).where(eq(coEmployees.id, id)); await endSessions(id, "admin"); msg = "Employee paused and signed out."; }
  else if (act === "end") { await db.update(coEmployees).set({ status: "revoked", trialStatus: "ended" }).where(eq(coEmployees.id, id)); await endSessions(id, "revoked"); msg = "Access ended. Their pending follow-ups stay — reassign them in Follow-ups."; }
  else return { error: "Unknown action." };
  await log(u.id, `trial_${act}`, "co_employee", id, { count });
  done();
  return { ok: msg };
}

/* ─── Assignments ─── */
export async function divideAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const campaignId = t(form, "campaignId", 40);
  const c = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, campaignId) });
  if (!c) return { error: "Campaign not found." };
  const ids = form.getAll("employees").map(String).filter(uuid);
  if (!ids.length) return { error: "Tick at least one employee." };
  const mode = t(form, "mode", 10);
  if (mode !== "per" && mode !== "all") return { error: "Choose how many: a set number each, or everything that's ready." };
  const perN = parseInt(t(form, "per", 5), 10);
  if (mode === "per" && !(perN > 0)) return { error: "Type how many each employee gets." };
  const per = mode === "all" ? null : Math.min(2000, perN);
  const res = await divideEvenly(campaignId, ids, per, form.get("useCities") === "1");
  await log(u.id, "assign_divide", "co_campaign", campaignId, { per, res });
  done();
  const total = Object.values(res).reduce((a, b) => a + b, 0);
  return { ok: total ? `Assigned ${total} businesses (${Object.values(res).join(" / ")}).` : "Nothing was assigned — no eligible businesses left, or today's limit is reached." };
}

export async function assignAreaAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const campaignId = t(form, "campaignId", 40); const emp = t(form, "employee", 40);
  if (!uuid(emp)) return { error: "Choose an employee." };
  const count = Math.max(1, Math.min(2000, parseInt(t(form, "count", 5), 10) || 0));
  const area = { city: t(form, "city", 80) || undefined, zip: t(form, "zip", 10) || undefined, county: t(form, "county", 80) || undefined };
  const got = await assignTo(campaignId, emp, count, area);
  await log(u.id, "assign_area", "co_employee", emp, { count, area, got });
  done();
  return { ok: got ? `Assigned ${got} businesses.` : "Nothing was assigned — no eligible businesses in that area, or today's limit is reached." };
}

/**
 * Assign by area (2026-12-21, owner): one employee, any mix of whole regions (North / East / South / West DFW) and
 * places (cities; Dallas by North / East / South). Refuses places that are another employee's area or where another
 * employee already has businesses — unless "share" is ticked. Optionally saves them as this employee's areas.
 */
export async function assignPlacesAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const campaignId = t(form, "campaignId", 40); const empId = t(form, "employee", 40);
  if (!uuid(campaignId)) return { error: "Choose a campaign." };
  if (!uuid(empId)) return { error: "Choose an employee." };
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, empId) });
  if (!e || e.status !== "active") return { error: "That employee isn't active." };
  const regions = form.getAll("regions").map(String).filter((r) => REGIONS.some((x) => x.id === r)) as RegionId[];
  const picked = form.getAll("places").map((x) => String(x).trim().slice(0, 80)).filter(Boolean);
  if (!regions.length && !picked.length) return { error: "Tick at least one region or city." };
  const emps = await employeesFor(campaignId);
  const board = await areaBoard(campaignId, emps);
  const want = new Map<string, (typeof board.places)[number]>();
  for (const p of board.places) if (regions.includes(p.region) || picked.some((x) => x.toLowerCase() === p.key.toLowerCase())) want.set(p.key.toLowerCase(), p);
  if (!want.size) return { error: "There are no businesses in what you ticked." };
  const share = false; // no sharing: a place someone else has is never offered (owner, 2026-12-21)
  const clashes = [...want.values()].map((p) => {
    if (p.claimedBy && p.claimedBy.id !== empId) return `${p.key} is ${p.claimedBy.name}'s area`;
    const other = p.held.find((h) => h.id !== empId);
    return other ? `${other.name} already has ${other.n} in ${p.key}` : null;
  }).filter((x): x is string => !!x);
  if (clashes.length && !share) return { error: `Nothing was assigned so work isn't doubled up: ${clashes.slice(0, 6).join("; ")}${clashes.length > 6 ? ` and ${clashes.length - 6} more` : ""}. Take it off them first under Who has which area.` };
  const raw = t(form, "count", 5);
  const count = raw ? Math.max(1, Math.min(5000, parseInt(raw, 10) || 0)) : 100000;
  const places = [...want.values()].map((p) => p.key);
  // Shared places are allowed only when the admin ticked Share; everything else stays out of other employees' areas.
  const got = await assignTo(campaignId, empId, count, { places }, { share });
  let saved = false;
  if (form.get("save") === "1") {
    const keep = new Set(e.cities.map((x) => x.toLowerCase()));
    const next = [...e.cities];
    // Never save something that's another employee's area (sharing work is fine; sharing the area isn't).
    const otherOwns = (p: { claimedBy: { id: string } | null }) => !!p.claimedBy && p.claimedBy.id !== empId;
    const wholeRegion = regions.filter((r) => !board.places.some((p) => p.region === r && otherOwns(p)));
    for (const r of wholeRegion) if (!keep.has(regionToken(r))) { next.push(regionToken(r)); keep.add(regionToken(r)); }
    for (const p of [...want.values()].filter((p) => !wholeRegion.includes(p.region) && !otherOwns(p))) if (!keep.has(p.key.toLowerCase())) { next.push(p.key); keep.add(p.key.toLowerCase()); }
    if (next.length !== e.cities.length) { await db.update(coEmployees).set({ cities: next }).where(eq(coEmployees.id, empId)); saved = true; }
  }
  const more = saved ? await fillSavedAreas(empId) : 0;
  await log(u.id, "assign_places", "co_employee", empId, { regions, places, count: raw || "all", share, got: got + more, saved });
  done();
  const area = [...regions.map(regionLabel), ...picked].join(", ");
  return { ok: `${got + more ? `Assigned ${got + more} businesses to ${e.firstName} (${area}).` : "Nothing new was assigned — everything ready there is already handed out, or today's limit is reached."}${saved ? ` Saved as ${e.firstName}'s area${regions.length + picked.length > 1 ? "s" : ""}.` : ""}` };
}

/** Take their not-yet-called businesses in these places back to unassigned. Businesses they already called stay with them. */
async function unassignUncalled(employeeId: string, places: string[] | null) {
  const rows = (await db.execute(sql`select b.id from co_businesses b where b.assigned_to = ${employeeId}
    ${places ? sql`and ${placesCond(places)}` : sql``}
    and not exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = ${employeeId})`)).rows as { id: string }[];
  return moveBusinesses(rows.map((r) => r.id), null);
}

/**
 * Take an area off an employee (2026-12-21, owner): a saved area ("region:north", a city) or a city they only hold
 * businesses in. Removes it from their saved areas AND puts their not-yet-called businesses there back to unassigned.
 */
export async function removeEmployeeArea(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40); const area = t(form, "area", 100);
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e || !area) return { error: "Employee not found." };
  const next = e.cities.filter((x) => x.toLowerCase() !== area.toLowerCase());
  await db.update(coEmployees).set({ cities: next }).where(eq(coEmployees.id, id));
  const places = e.campaignId ? await placesForClaims(e.campaignId, [area]) : [];
  const moved = places.length ? await unassignUncalled(id, places) : 0;
  await log(u.id, "employee_area_removed", "co_employee", id, { area, moved });
  done();
  return { ok: `Took ${areaText([area])} off ${e.firstName}${moved ? ` — ${moved} not-yet-called businesses are unassigned again` : ""}.` };
}

/** Clear one employee: no saved areas, and every business they haven't called goes back to unassigned. */
export async function clearEmployeeAreas(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) return { error: "Employee not found." };
  await db.update(coEmployees).set({ cities: [] }).where(eq(coEmployees.id, id));
  const moved = await unassignUncalled(id, null);
  await log(u.id, "employee_cleared", "co_employee", id, { areas: e.cities, moved });
  done();
  return { ok: `${e.firstName} is cleared: no areas${moved ? `, ${moved} businesses unassigned` : ""}. Businesses they already called stay on their list.` };
}

/** Start over: every employee in this campaign loses their areas and their not-yet-called businesses. */
export async function clearAllAreas(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const campaignId = t(form, "campaignId", 40);
  if (!uuid(campaignId)) return { error: "Choose a campaign." };
  const emps = await employeesFor(campaignId);
  let moved = 0;
  for (const e of emps) { await db.update(coEmployees).set({ cities: [] }).where(eq(coEmployees.id, e.id)); moved += await unassignUncalled(e.id, null); }
  await log(u.id, "areas_cleared_all", "co_campaign", campaignId, { employees: emps.length, moved });
  done();
  return { ok: `Started over: nobody has an area now and ${moved} businesses are unassigned. Businesses already called stay with whoever called them.` };
}

export async function reassignAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const from = t(form, "from", 40); const to = t(form, "to", 40);
  if (!uuid(from)) return { error: "Choose who to move from." };
  if (to && to === from) return { error: "Pick a different employee." };
  const n = await reassignIncomplete(from, uuid(to) ? to : null);
  await log(u.id, "assign_reassign", "co_employee", from, { to: to || null, moved: n });
  done();
  return { ok: n ? `Moved ${n} businesses${to ? "" : " back to unassigned"}. Their follow-ups went with them.` : "No incomplete businesses to move." };
}

export async function moveSelected(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const ids = form.getAll("ids").map(String).filter(uuid);
  if (!ids.length) return { error: "Tick at least one business." };
  const to = t(form, "to", 40);
  // New hand-outs never include confirmed, do-not-contact or permanently closed businesses.
  const ok = uuid(to) ? (await db.select({ id: coBusinesses.id }).from(coBusinesses).where(and(inArray(coBusinesses.id, ids), ne(coBusinesses.participation, "confirmed"), eq(coBusinesses.doNotContact, false), sql`${coBusinesses.closed} is distinct from 'permanent'`))).map((r) => r.id) : ids;
  const skipped = ids.length - ok.length;
  const n = await moveBusinesses(ok, uuid(to) ? to : null);
  await log(u.id, "assign_move", "co_business", ids[0], { ids, to: to || null });
  done();
  return { ok: (to ? `Assigned ${n} businesses.` : `Removed ${n} assignments.`) + (skipped ? ` ${skipped} skipped (confirmed, do-not-contact or closed).` : "") };
}

/* ─── Import ─── */
export async function uploadImport(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const campaignId = t(form, "campaignId", 40);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a CSV file." };
  if (file.size > 3 * 1024 * 1024) return { error: "That file is too big (3 MB max)." };
  if (!/\.csv$/i.test(file.name) && !/csv|text/.test(file.type)) return { error: "Upload a .csv file. (In Excel or Google Sheets: File → Download → CSV.)" };
  const text = await file.text();
  const all = parseCsv(text);
  if (all.length < 2) return { error: "The file has no rows under the header." };
  if (all.length > 5001) return { error: "Up to 5,000 businesses per file — split it into smaller files." };
  const { createHash } = await import("node:crypto");
  const fileHash = createHash("sha256").update(text).digest("hex");
  const dupe = await db.query.coImports.findFirst({ where: and(eq(coImports.campaignId, campaignId), eq(coImports.fileHash, fileHash), eq(coImports.status, "imported")) });
  if (dupe) return { error: `This exact file was already imported on ${dupe.importedAt?.toLocaleDateString("en-US", { timeZone: "America/Chicago" })}.` };
  const [headers, ...rows] = all;
  const [imp] = await db.insert(coImports).values({ campaignId, fileName: file.name.slice(0, 200), fileHash, headers, rows, mapping: guessMapping(headers), uploadedBy: u.id }).returning({ id: coImports.id });
  await log(u.id, "import_uploaded", "co_import", imp.id, { file: file.name, rows: rows.length });
  redirect(`/admin/co/data/import/${imp.id}`);
}

export async function saveMapping(_: FormState, form: FormData): Promise<FormState> {
  await admin();
  const id = t(form, "id", 40);
  const imp = await db.query.coImports.findFirst({ where: eq(coImports.id, id) });
  if (!imp || imp.status !== "preview") return { error: "This import can't be changed any more." };
  const m: Record<string, number> = {};
  for (const fld of IMPORT_FIELDS) { const v = t(form, `map_${fld.key}`, 4); if (v !== "" && !isNaN(+v) && +v >= 0 && +v < imp.headers.length) m[fld.key] = +v; }
  if (m.name === undefined) return { error: "Choose which column holds the business name." };
  await db.update(coImports).set({ mapping: m }).where(eq(coImports.id, id));
  revalidatePath(`/admin/co/data/import/${id}`);
  return { ok: "Columns updated — the preview below is refreshed." };
}

export async function confirmImport(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const r = await commitImport(id, u.id);
  if (r.error) return { error: r.error };
  done();
  redirect(`/admin/co/data/import/${id}`);
}

export async function cancelImport(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40);
  await db.update(coImports).set({ status: "cancelled", rows: [] }).where(and(eq(coImports.id, id), eq(coImports.status, "preview")));
  await log(u.id, "import_cancelled", "co_import", id);
  redirect("/admin/co/data");
}

/* ─── Businesses ─── */
export async function editBusiness(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const b = await db.query.coBusinesses.findFirst({ where: eq(coBusinesses.id, id) });
  if (!b) return { error: "Business not found." };
  const keys = ["name", "category", "street", "suite", "city", "state", "zip", "county", "phone", "altPhone", "ownerName", "contactPerson", "email", "website", "instagram", "facebook", "storeHours", "notes"] as const;
  const vals: Record<string, string | null> = {};
  for (const k of keys) vals[k] = t(form, k, k === "notes" ? 4000 : 300) || null;
  if (!vals.name) return { error: "The business needs a name." };
  if (vals.zip && !/^\d{5}(-\d{4})?$/.test(vals.zip)) return { error: "ZIP codes are 5 digits." };
  const pn = normPhone(vals.phone); if (vals.phone && pn) vals.phone = prettyPhone(pn);
  const before: Record<string, unknown> = {}; const after: Record<string, unknown> = {};
  for (const k of keys) if ((b as Record<string, unknown>)[k] !== vals[k]) { before[k] = (b as Record<string, unknown>)[k]; after[k] = vals[k]; }
  if (!Object.keys(after).length) return { ok: "No changes." };
  await db.update(coBusinesses).set({ ...vals, phoneNorm: pn || null, updatedAt: new Date() } as Partial<typeof coBusinesses.$inferInsert>).where(eq(coBusinesses.id, id));
  await db.insert(coCorrections).values({ businessId: id, kind: "admin_edit", before, after, adminUserId: u.id, status: "applied" });
  await log(u.id, "business_edited", "co_business", id, after, before);
  done();
  return { ok: "Saved. The original imported record is kept." };
}

/** Admin-only status changes (this is how a confirmed participant can be changed — never by a caller). */
export async function setBusinessStatus(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const b = await db.query.coBusinesses.findFirst({ where: eq(coBusinesses.id, id) });
  if (!b) return { error: "Business not found." };
  const participation = t(form, "participation", 20);
  const vals = {
    participation: ["none", "interested", "confirmed", "declined"].includes(participation) ? participation : b.participation,
    doNotContact: form.get("dnc") === "1",
    closed: ["temporary", "permanent"].includes(t(form, "closed", 20)) ? t(form, "closed", 20) : null,
    ...(participation === "confirmed" && b.participation !== "confirmed" ? { confirmedAt: new Date() } : {}),
    updatedAt: new Date(),
  };
  await db.update(coBusinesses).set(vals).where(eq(coBusinesses.id, id));
  if (vals.participation === "confirmed") await db.insert(coDeliveries).values({ businessId: id, campaignId: b.campaignId }).onConflictDoNothing();
  await db.insert(coCorrections).values({ businessId: id, kind: "admin_edit", before: { participation: b.participation, dnc: b.doNotContact, closed: b.closed }, after: vals, adminUserId: u.id, status: "applied" });
  await log(u.id, "business_status", "co_business", id, vals, { participation: b.participation });
  done();
  return { ok: "Saved." };
}

/** accept keeps a caller's change; reject puts the earlier values back (address) or leaves the record as it was. */
export async function reviewCorrection(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40); const decision = t(form, "decision", 10);
  const c = await db.query.coCorrections.findFirst({ where: and(eq(coCorrections.id, id), eq(coCorrections.status, "pending")) });
  if (!c || !["accept", "reject"].includes(decision)) return;
  if (decision === "reject" && (c.kind === "correction" || c.kind === "different_location")) {
    const before = (c.before ?? {}) as Record<string, string | null>;
    await db.update(coBusinesses).set({ ...before, phoneNorm: normPhone(before.phone) || null, verifyStatus: "needs_update", updatedAt: new Date() } as Partial<typeof coBusinesses.$inferInsert>).where(eq(coBusinesses.id, c.businessId));
  }
  if (decision === "accept" && c.kind === "participation_change") {
    await db.update(coBusinesses).set({ participation: "declined", updatedAt: new Date() }).where(eq(coBusinesses.id, c.businessId));
    await db.update(coDeliveries).set({ status: "cancelled", removalStatus: "required", updatedAt: new Date() }).where(and(eq(coDeliveries.businessId, c.businessId), inArray(coDeliveries.status, ["delivered", "placement_confirmed"])));
    await db.update(coDeliveries).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(coDeliveries.businessId, c.businessId), inArray(coDeliveries.status, ["awaiting", "scheduled", "ready", "rescheduled"])));
  }
  if (decision === "accept" && c.kind === "promo_change") {
    const after = (c.after ?? {}) as { promo?: string };
    const p = await db.query.coPromotions.findFirst({ where: eq(coPromotions.businessId, c.businessId) });
    if (p) {
      await db.update(coPromotions).set({ status: after.promo === "pending" ? "pending" : "withdrawn", updatedAt: new Date() }).where(eq(coPromotions.id, p.id));
      if (p.supporterId) await db.update(communitySupporters).set({ status: "removed", removedAt: new Date(), removedReason: "Promotional permission changed" }).where(eq(communitySupporters.id, p.supporterId));
    }
  }
  await db.update(coCorrections).set({ status: decision === "accept" ? "accepted" : "rejected", reviewedBy: u.id, reviewedAt: new Date() }).where(eq(coCorrections.id, id));
  await log(u.id, `correction_${decision}`, "co_correction", id, { kind: c.kind });
  done();
}

/* ─── Follow-ups ─── */
export async function followUpAction(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40); const act = t(form, "act", 20);
  const fu = await db.query.coFollowUps.findFirst({ where: eq(coFollowUps.id, id) });
  if (!fu) return;
  if (act === "cancel") await db.update(coFollowUps).set({ status: "cancelled" }).where(eq(coFollowUps.id, id));
  else if (act === "complete") await db.update(coFollowUps).set({ status: "completed", completedAt: new Date() }).where(eq(coFollowUps.id, id));
  else if (act === "reassign") {
    const to = t(form, "to", 40);
    // The business moves with its follow-up, so the new caller can open it.
    await moveBusinesses([fu.businessId], uuid(to) ? to : null);
  } else if (act === "reschedule") {
    const d = day(t(form, "date", 10)); const tm = t(form, "time", 5);
    if (!d || !/^\d{2}:\d{2}$/.test(tm)) return;
    await db.update(coFollowUps).set({ status: "rescheduled" }).where(eq(coFollowUps.id, id));
    await db.insert(coFollowUps).values({ businessId: fu.businessId, campaignId: fu.campaignId, employeeId: fu.employeeId, reportId: fu.reportId, dueAt: chicagoToUtc(d, tm), reason: fu.reason, contact: fu.contact, phone: fu.phone, priority: fu.priority });
  } else return;
  await log(u.id, `followup_${act}`, "co_follow_up", id);
  done();
}

/* ─── Promotion ─── */
export async function promoAction(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40); const act = t(form, "act", 20);
  const p = await db.query.coPromotions.findFirst({ where: eq(coPromotions.id, id) });
  if (!p) return { error: "Not found." };
  if (act === "save") {
    const vals = {
      publicName: t(form, "publicName", 160) || null, street: t(form, "street", 200) || null, suite: t(form, "suite", 60) || null, city: t(form, "city", 80) || null,
      state: t(form, "state", 20) || null, zip: t(form, "zip", 10) || null, phone: t(form, "phone", 40) || null, website: t(form, "website", 300) || null,
      instagram: t(form, "instagram", 300) || null, facebook: t(form, "facebook", 300) || null, description: t(form, "description", 1000) || null,
      imageUrl: t(form, "imageUrl", 500) || null, updatedAt: new Date(),
    };
    if (vals.imageUrl && !(p.logoOk || p.storefrontOk || p.interiorOk || p.providedPhotosOk)) return { error: "No logo or photo permission was recorded for this business — leave the image empty." };
    if (vals.imageUrl && !/^https:\/\//.test(vals.imageUrl)) return { error: "The image must be an https link." };
    await db.update(coPromotions).set(vals).where(eq(coPromotions.id, id));
    await log(u.id, "promo_saved", "co_promotion", id, vals);
    done(); return { ok: "Listing saved." };
  }
  if (act === "approve") {
    if (!["review", "granted", "unpublished"].includes(p.status)) return { error: "Only listings with permission can be approved." };
    await db.update(coPromotions).set({ status: "approved", reviewedBy: u.id, reviewedAt: new Date(), updatedAt: new Date() }).where(eq(coPromotions.id, id));
  } else if (act === "publish") {
    if (!["approved", "unpublished"].includes(p.status)) return { error: "Approve the listing first." };
    const b = await db.query.coBusinesses.findFirst({ where: eq(coBusinesses.id, p.businessId) });
    const { geocode } = await import("@/lib/geocode");
    const pt = await geocode(p.street, p.city, p.state ?? "TX", p.zip).catch(() => null);
    const vals = {
      ownerId: u.id, name: p.publicName || b?.name || "Business", kind: b?.category || "Local business", cityName: p.city, state: p.state ?? "TX",
      comment: p.description, logoUrl: p.imageUrl && (p.logoOk || p.storefrontOk || p.providedPhotosOk || p.interiorOk) ? p.imageUrl : null,
      saidYesName: p.repName || "Authorized representative", saidYesTitle: p.repPosition, street: p.street, zip: p.zip, lat: pt?.lat ?? null, lng: pt?.lng ?? null,
      sourceType: "campaign", sourceId: p.id, status: "published", addedBy: u.id, approvedBy: u.id, approvedAt: new Date(), removedAt: null, removedReason: null,
    };
    const [s] = await db.insert(communitySupporters).values(vals).onConflictDoUpdate({ target: [communitySupporters.sourceType, communitySupporters.sourceId], set: vals }).returning({ id: communitySupporters.id });
    await db.update(coPromotions).set({ status: "published", publishedAt: new Date(), supporterId: s.id, updatedAt: new Date() }).where(eq(coPromotions.id, id));
  } else if (act === "unpublish" || act === "withdraw" || act === "remove") {
    if (p.supporterId) await db.update(communitySupporters).set({ status: "removed", removedAt: new Date(), removedReason: act === "withdraw" ? "Permission withdrawn" : "Unpublished" }).where(eq(communitySupporters.id, p.supporterId));
    await db.update(coPromotions).set({ status: act === "withdraw" ? "withdrawn" : act === "remove" ? "not_authorized" : "unpublished", updatedAt: new Date() }).where(eq(coPromotions.id, id));
  } else return { error: "Unknown action." };
  await log(u.id, `promo_${act}`, "co_promotion", id);
  done();
  return { ok: { approve: "Approved for publication.", publish: "Published on the Community Supporters list.", unpublish: "Unpublished.", withdraw: "Marked as permission withdrawn and taken down.", remove: "Removed." }[act] };
}

/* ─── Deliveries ─── */
export async function saveDelivery(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const status = t(form, "status", 30); const removal = t(form, "removalStatus", 30);
  if (!DELIVERY[status] || !REMOVAL[removal]) return { error: "Choose a delivery and removal status." };
  const photo = t(form, "photoUrl", 500);
  if (photo && !/^https:\/\//.test(photo)) return { error: "The photo must be an https link." };
  const vals = {
    status, removalStatus: removal, scheduledDate: day(t(form, "scheduledDate", 10)), scheduledTime: /^\d{2}:\d{2}$/.test(t(form, "scheduledTime", 5)) ? t(form, "scheduledTime", 5) : null,
    assignedTo: t(form, "assignedTo", 120) || null, notes: t(form, "notes", 2000) || null, placementConfirmation: t(form, "placementConfirmation", 500) || null,
    photoUrl: photo || null, removalInstructions: t(form, "removalInstructions", 1000) || null, removalDate: day(t(form, "removalDate", 10)), updatedBy: u.id, updatedAt: new Date(),
  };
  await db.update(coDeliveries).set(vals).where(eq(coDeliveries.id, id));
  await log(u.id, "delivery_saved", "co_delivery", id, vals);
  done();
  return { ok: "Saved." };
}

/* ─── Scripts ─── */
export async function saveScript(_: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  const title = t(form, "title", 160);
  if (!title) return { error: "Give the script a title." };
  const sections: Record<string, string> = {};
  for (const s of SCRIPT_SECTIONS) { const v = t(form, `s_${s.key}`, 20000); if (v) sections[s.key] = v; }
  const file = form.get("file");
  if (file instanceof File && file.size) {
    if (file.size > 5 * 1024 * 1024) return { error: "That document is too big (5 MB max)." };
    const buf = Buffer.from(await file.arrayBuffer());
    let text = "";
    if (/\.txt$/i.test(file.name)) text = buf.toString("utf8");
    else if (/\.docx$/i.test(file.name)) text = (await (await import("mammoth")).extractRawText({ buffer: buf })).value;
    else if (/\.pdf$/i.test(file.name)) { const { extractText, getDocumentProxy } = await import("unpdf"); text = String((await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: true })).text); }
    else return { error: "Upload a .txt, .docx or .pdf document." };
    sections.intro = [sections.intro, text.trim()].filter(Boolean).join("\n\n");
  }
  if (!Object.keys(sections).length) return { error: "Add the script text (or upload a document)." };
  const campaignId = t(form, "campaignId", 40);
  if (id) {
    await db.update(coScripts).set({ title, sections, updatedAt: new Date() }).where(eq(coScripts.id, id));
    await log(u.id, "script_saved", "co_script", id);
    done(); return { ok: "Draft saved. Callers keep seeing the published version until you publish this one." };
  }
  const [s] = await db.insert(coScripts).values({ title, sections, status: "draft", campaignId: uuid(campaignId) ? campaignId : null, createdBy: u.id }).returning({ id: coScripts.id });
  await log(u.id, "script_created", "co_script", s.id);
  done(); redirect(`/admin/co/scripts?s=${s.id}`);
}

export async function scriptAction(form: FormData) {
  const u = await admin();
  const id = t(form, "id", 40); const act = t(form, "act", 20);
  const s = await db.query.coScripts.findFirst({ where: eq(coScripts.id, id) });
  if (!s) return;
  if (act === "publish") {
    const [{ v }] = (await db.execute(sql`select coalesce(max(version), 0) v from co_script_versions where script_id = ${id}`)).rows as { v: number }[];
    const [ver] = await db.insert(coScriptVersions).values({ scriptId: id, version: Number(v) + 1, sections: s.sections, note: t(form, "note", 300) || null, publishedAt: new Date(), createdBy: u.id }).returning({ id: coScriptVersions.id });
    await db.update(coScripts).set({ status: "published", publishedVersionId: ver.id, updatedAt: new Date() }).where(eq(coScripts.id, id));
    const cid = t(form, "campaignId", 40);
    if (form.get("useForCampaign") === "1" && uuid(cid)) await db.update(coCampaigns).set({ scriptId: id }).where(eq(coCampaigns.id, cid));
  } else if (act === "archive") await db.update(coScripts).set({ status: "archived", updatedAt: new Date() }).where(eq(coScripts.id, id));
  else if (act === "restore") {
    const vid = t(form, "versionId", 40);
    const v = await db.query.coScriptVersions.findFirst({ where: and(eq(coScriptVersions.id, vid), eq(coScriptVersions.scriptId, id)) });
    if (v) await db.update(coScripts).set({ sections: v.sections, updatedAt: new Date() }).where(eq(coScripts.id, id));
  } else return;
  await log(u.id, `script_${act}`, "co_script", id);
  done();
}

/**
 * Owner works the calling list herself (2026-12-20, owner: "I want to be able to log in and also do some work if I have
 * not hired anybody"). Opens the caller workspace as her own caller record — her Nearest sign-in is the login, no access
 * number. The record is made the first time (shows in Employees as "Owner · <name>") and can be given businesses like
 * any caller.
 */
export async function workAsCaller() {
  const u = await admin();
  const c = await currentCampaign((await cookies()).get("co_c")?.value);
  const r = await openOwnerSession(u.id, u.firstName ?? "", u.lastName ?? "", c.id);
  if (r.error) redirect("/admin/co/employees?err=" + encodeURIComponent(r.error));
  await log(u.id, r.created ? "owner_caller_created" : "owner_caller_opened", "co_campaign", c.id, {});
  redirect("/campaign-outreach");
}

// ── Spreadsheet callers (owner, 2026-12-21): upload a filled-in call sheet → call reports ──
export type SheetState = { error?: string; result?: import("@/lib/co/sheet").SheetResult };
export async function uploadCallSheet(_p: SheetState, form: FormData): Promise<SheetState> {
  const u = await admin();
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Employee not found." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose the filled-in call sheet." };
  if (file.size > 8 * 1024 * 1024) return { error: "That file is too big (8 MB max)." };
  const { importCallSheet } = await import("@/lib/co/sheet");
  const res = await importCallSheet(id, file.name, Buffer.from(await file.arrayBuffer()));
  if ("error" in res) return { error: res.error };
  await log(u.id, "call_sheet_uploaded", "co_employee", id, { file: file.name.slice(0, 200), saved: res.saved, already: res.already, problems: res.problems.length, notCalled: res.notCalled });
  revalidatePath(`/admin/co/employees/${id}`);
  return { result: res };
}

// ── Close and delete an employee (owner, 2026-12-21) ──
/** Removes the employee from the system: signs them out, their access number stops working, every business on their
 *  list goes back to unassigned, their open follow-ups become unassigned (reassign them in Follow-ups) and the
 *  employee record is deleted. Their call reports stay as history (the report keeps their name). Can't be undone. */
export async function deleteEmployee(_p: FormState, form: FormData): Promise<FormState> {
  const u = await admin();
  const id = t(form, "id", 40);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Employee not found." };
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) return { error: "Employee not found." };
  await endSessions(id, "revoked");
  const freed = await db.update(coBusinesses).set({ assignedTo: null, assignedAt: null, assignSeq: null, updatedAt: new Date() })
    .where(eq(coBusinesses.assignedTo, id)).returning({ id: coBusinesses.id });
  const fus = await db.update(coFollowUps).set({ employeeId: null }).where(and(eq(coFollowUps.employeeId, id), eq(coFollowUps.status, "scheduled"))).returning({ id: coFollowUps.id });
  await db.execute(sql`delete from co_sessions where employee_id = ${id}`);
  await db.delete(coEmployees).where(eq(coEmployees.id, id));
  const { codeHash: _h, codeEnc: _c, ...snap } = e;
  await log(u.id, "employee_deleted", "co_employee", id, { businessesUnassigned: freed.length, followUpsUnassigned: fus.length }, snap);
  done();
  redirect(`/admin/co/employees?deleted=${encodeURIComponent(`${e.firstName} ${e.lastName} (${e.employeeNo})`)}`);
}

// ── Spreadsheet callers' private, auto-updating call sheet link (owner, 2026-12-21) ──
export async function callSheetLink(id: string, fresh = false): Promise<{ link?: string; error?: string }> {
  const u = await admin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Employee not found." };
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, id) });
  if (!e) return { error: "Employee not found." };
  if (e.status !== "active") return { error: `${e.firstName}'s access is off, so the link won't open. Give access back first.` };
  const { sheetLinkFor, newSheetLink, SHEET_PATH } = await import("@/lib/co/sheet-link");
  const token = fresh ? await newSheetLink(id) : await sheetLinkFor(id);
  await log(u.id, fresh ? "call_sheet_link_new" : "call_sheet_link_viewed", "co_employee", id, {});
  const { SITE_URL } = await import("@/lib/public/site");
  return { link: `${SITE_URL}${SHEET_PATH}${token}` };
}
