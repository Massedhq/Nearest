import "server-only";
import { fillSavedAreas } from "./assign";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, coBusinesses, coCallReports, coFollowUps, coCorrections, coPromotions, coDeliveries, coScripts, coCampaigns } from "@/db";
import { chicagoToUtc } from "@/lib/time";
import { OUTCOMES, POSITIONS, VERIFY, PLACEMENT, PROMO_ANSWER, NO_CONTACT, normPhone, prettyPhone } from "./constants";
import type { CoViewer } from "./auth";

/**
 * The caller's side of the Campaign Outreach CRM. Every query is limited to businesses assigned to THIS caller
 * (co_businesses.assigned_to) — a caller can't open, save or see anything else, whatever URL they type.
 */

/** "Completed" = this caller saved at least one call report for the business. */
const DONE = sql<boolean>`exists (select 1 from co_call_reports r where r.business_id = ${coBusinesses.id} and r.employee_id = ${coBusinesses.assignedTo})`;

export async function myList(employeeId: string) {
  await fillSavedAreas(employeeId).catch(() => 0); // new businesses in their saved areas show up by themselves
  return db.select({ id: coBusinesses.id, businessId: coBusinesses.businessId, name: coBusinesses.name, city: coBusinesses.city, phone: coBusinesses.phone,
    lastOutcome: coBusinesses.lastOutcome, participation: coBusinesses.participation, done: DONE })
    .from(coBusinesses).where(eq(coBusinesses.assignedTo, employeeId)).orderBy(asc(coBusinesses.assignSeq), asc(coBusinesses.name));
}

export async function myBusiness(employeeId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await db.query.coBusinesses.findFirst({ where: and(eq(coBusinesses.id, id), eq(coBusinesses.assignedTo, employeeId)) })) ?? null;
}

export async function myHistory(employeeId: string, businessId: string) {
  // Only for a business that's assigned to this caller — includes earlier callers' reports so the history carries over.
  if (!(await myBusiness(employeeId, businessId))) return [];
  return db.select().from(coCallReports).where(eq(coCallReports.businessId, businessId)).orderBy(desc(coCallReports.submittedAt)).limit(30);
}

export async function myFollowUps(employeeId: string) {
  return db.select({ id: coFollowUps.id, dueAt: coFollowUps.dueAt, reason: coFollowUps.reason, contact: coFollowUps.contact, phone: coFollowUps.phone,
    priority: coFollowUps.priority, status: coFollowUps.status, businessId: coFollowUps.businessId, name: coBusinesses.name, city: coBusinesses.city })
    .from(coFollowUps).innerJoin(coBusinesses, eq(coBusinesses.id, coFollowUps.businessId))
    .where(and(eq(coBusinesses.assignedTo, employeeId), eq(coFollowUps.status, "scheduled")))
    .orderBy(asc(coFollowUps.dueAt));
}

export async function myStats(employeeId: string) {
  const list = await myList(employeeId);
  const fus = await myFollowUps(employeeId);
  return {
    assigned: list.length, completed: list.filter((b) => b.done).length, remaining: list.filter((b) => !b.done).length,
    confirmed: list.filter((b) => b.participation === "confirmed").length, followUps: fus.length,
    overdue: fus.filter((f) => f.dueAt.getTime() < Date.now()).length,
  };
}

/** The published script version for a campaign (callers only ever see published versions). */
export async function publishedScript(campaignId: string | null) {
  if (!campaignId) return null;
  const c = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, campaignId), columns: { scriptId: true } });
  if (!c?.scriptId) return null;
  const s = await db.query.coScripts.findFirst({ where: eq(coScripts.id, c.scriptId) });
  if (!s?.publishedVersionId || s.status === "archived") return null;
  const { coScriptVersions } = await import("@/db");
  const v = await db.query.coScriptVersions.findFirst({ where: eq(coScriptVersions.id, s.publishedVersionId) });
  return v ? { title: s.title, version: v.version, versionId: v.id, sections: v.sections } : null;
}

const f = (form: FormData, k: string, max = 500) => String(form.get(k) ?? "").trim().slice(0, max);
const bag = (form: FormData, prefix: string, keys: string[]) => {
  const o: Record<string, string> = {};
  for (const k of keys) { const v = f(form, `${prefix}${k}`, 1000); if (v) o[k] = v; }
  return o;
};

export type SaveResult = { error?: string; ok?: string; reportNo?: string; nextId?: string | null; listDone?: boolean };

/** Save one call report and everything it changes. Each save is its own history row; double submits are ignored. */
/** opts.sheet = a row from a spreadsheet caller's call sheet, entered after the fact — a call back day that has already
 *  passed is kept (the follow-up simply shows as overdue). */
export async function saveCallReport(v: CoViewer, form: FormData, opts: { sheet?: boolean } = {}): Promise<SaveResult> {
  const e = v.employee;
  if (!v.campaign || v.campaign.status !== "active") return { error: "This campaign isn't active right now, so reports can't be saved." };
  const businessId = f(form, "businessId", 40);
  const b = await myBusiness(e.id, businessId);
  if (!b) return { error: "This business isn't on your list." };
  const clientKey = f(form, "clientKey", 64);
  if (!/^[a-z0-9-]{16,64}$/i.test(clientKey)) return { error: "Refresh the page and try again." };

  const outcome = f(form, "outcome", 40);
  if (!OUTCOMES[outcome]) return { error: "Choose the call outcome." };
  const verify = f(form, "verify", 40) || "not_verified";
  if (!VERIFY[verify]) return { error: "Choose an address verification option." };
  const contactName = f(form, "contactName", 120);
  const contactPosition = f(form, "contactPosition", 40);
  if (contactPosition && !POSITIONS[contactPosition]) return { error: "Choose the contact's position." };
  if (!NO_CONTACT.has(outcome) && outcome !== "owner_unavailable" && outcome !== "do_not_contact" && !contactName) return { error: "Who did you speak with? Add their name." };
  if (!NO_CONTACT.has(outcome) && !contactPosition) return { error: "Choose the position of the person you spoke with." };
  const placement = f(form, "placement", 20) || "not_discussed";
  const promo = f(form, "promo", 20) || "not_discussed";
  if (!PLACEMENT[placement] || !PROMO_ANSWER[promo]) return { error: "Check the placement and promotion answers." };
  if (outcome === "confirmed") {
    if (contactPosition !== "owner" && contactPosition !== "authorized") return { error: "A confirmed participant must be confirmed by the owner or an authorized representative. Change the position, or choose Interested / Follow-up required." };
    if (placement !== "approved") return { error: "A confirmed participant has agreed to host the materials — set material placement to \"Yes — approved\"." };
  }
  const verifyDetails = verify === "needs_update"
    ? bag(form, "u_", ["street", "suite", "city", "state", "zip", "county", "phone", "name"])
    : verify === "different_location" ? bag(form, "d_", ["name", "street", "suite", "city", "state", "zip", "county", "phone", "contact", "reason"]) : {};
  if (verify === "needs_update" && !Object.keys(verifyDetails).length) return { error: "Type the corrected information, or choose another verification option." };
  if (verify === "different_location" && (!verifyDetails.street || !verifyDetails.city || !verifyDetails.zip)) return { error: "For a different location, add at least the street, city and ZIP." };
  if (verifyDetails.zip && !/^\d{5}$/.test(verifyDetails.zip)) return { error: "ZIP codes are 5 digits." };
  const placementDetails = placement === "approved" || placement === "pending"
    ? bag(form, "p_", ["contactName", "contactPosition", "spot", "otherSpot", "instructions", "date", "time", "special", "notes"]) : {};
  const promoDetails = promo === "granted" || promo === "pending"
    ? bag(form, "pr_", ["repName", "repPosition", "date", "publicName", "street", "suite", "city", "state", "zip", "phone", "website", "instagram", "facebook", "description", "preferences"]) : {};
  const perms = { logo: form.get("pr_logo") === "1", storefront: form.get("pr_storefront") === "1", interior: form.get("pr_interior") === "1", provided: form.get("pr_provided") === "1" };
  if (promo === "granted" && !promoDetails.repName) return { error: "Add the name of the person who granted promotional permission." };
  const followUp = form.get("followUp") === "yes";
  const cbDate = f(form, "cbDate", 10); const cbTime = f(form, "cbTime", 5);
  if (followUp && (!/^\d{4}-\d{2}-\d{2}$/.test(cbDate) || !/^\d{2}:\d{2}$/.test(cbTime))) return { error: "Pick a callback date and time (Texas Central Time)." };
  if (outcome === "follow_up" && !followUp) return { error: "Follow-up required — set a callback date and time." };
  const callbackAt = followUp ? chicagoToUtc(cbDate, cbTime) : null;
  if (callbackAt && !opts.sheet && callbackAt.getTime() < Date.now() - 5 * 60_000) return { error: "The callback time is in the past. Pick a later time." };
  const dur = f(form, "duration", 4); const durationMin = dur ? Math.max(0, Math.min(240, parseInt(dur, 10) || 0)) : null;
  const notes = f(form, "notes", 8000);
  const calledDate = f(form, "calledDate", 10); const calledTime = f(form, "calledTime", 5);
  const calledAt = /^\d{4}-\d{2}-\d{2}$/.test(calledDate) && /^\d{2}:\d{2}$/.test(calledTime) ? chicagoToUtc(calledDate, calledTime) : new Date();

  const script = await publishedScript(b.campaignId);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()).replace(/-/g, "");
  const reportNo = `CR-${day}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const snapshot = { name: b.name, businessId: b.businessId, phone: b.phone, street: b.street, suite: b.suite, city: b.city, state: b.state, zip: b.zip, county: b.county };
  const inserted = await db.insert(coCallReports).values({
    reportNo, clientKey, businessId: b.id, campaignId: b.campaignId, employeeId: e.id, employeeName: `${e.firstName} ${e.lastName}`,
    calledAt, snapshot, verifyStatus: verify, verifyDetails, storeHours: f(form, "storeHours", 200) || null,
    contactName: contactName || null, contactPosition: contactPosition || null, decisionMaker: f(form, "decisionMaker", 120) || null,
    altPhone: f(form, "altPhone", 40) || null, preferredContact: f(form, "preferredContact", 40) || null, contactEmail: f(form, "contactEmail", 200) || null,
    bestTime: f(form, "bestTime", 200) || null, availability: f(form, "availability", 300) || null,
    outcome, placement, placementDetails, promo, promoDetails: { ...promoDetails, ...Object.fromEntries(Object.entries(perms).map(([k, val]) => [`perm_${k}`, val ? "yes" : "no"])) },
    notes: notes || null, followUp, callbackAt, followUpReason: f(form, "fuReason", 300) || null, followUpPriority: f(form, "fuPriority", 10) || null,
    durationMin, scriptVersionId: script?.versionId ?? null,
  }).onConflictDoNothing().returning({ id: coCallReports.id });
  if (!inserted.length) {
    const prev = await db.query.coCallReports.findFirst({ where: eq(coCallReports.clientKey, clientKey), columns: { reportNo: true } });
    return { ok: "Already saved.", reportNo: prev?.reportNo, nextId: opts.sheet ? null : await nextFor(e.id, b.id) };
  }
  const reportId = inserted[0].id;

  // ── Business record ──
  const set: Record<string, unknown> = { attempts: sql`${coBusinesses.attempts} + 1`, lastCallAt: new Date(), lastOutcome: outcome, updatedAt: new Date() };
  const storeHours = f(form, "storeHours", 200); if (storeHours) set.storeHours = storeHours;
  if (contactName) set.contactPerson = contactName;
  const dm = f(form, "decisionMaker", 120); if (dm) set.ownerName = dm;
  const alt = f(form, "altPhone", 40); if (alt) set.altPhone = prettyPhone(normPhone(alt) || alt);
  const em = f(form, "contactEmail", 200); if (em) set.email = em;
  if (outcome === "do_not_contact") set.doNotContact = true;
  if (outcome === "perm_closed" || verify === "closed") set.closed = "permanent";
  else if (outcome === "temp_closed") set.closed = "temporary";
  else if (b.closed === "temporary") set.closed = null;
  if (verify !== "not_verified") { set.verifyStatus = verify; set.verifiedAt = new Date(); set.verifiedBy = e.id; }
  const corrections: (typeof coCorrections.$inferInsert)[] = [];
  if (verify === "needs_update" || verify === "different_location") {
    const before = { name: b.name, street: b.street, suite: b.suite, city: b.city, state: b.state, zip: b.zip, county: b.county, phone: b.phone };
    const d = verifyDetails; const apply: Record<string, string> = {};
    for (const k of ["name", "street", "suite", "city", "state", "zip", "county"]) if (d[k]) apply[k] = d[k];
    if (d.phone) { const n = normPhone(d.phone); apply.phone = n ? prettyPhone(n) : d.phone; set.phoneNorm = n || null; }
    Object.assign(set, apply);
    if (d.contact) set.contactPerson = d.contact;
    corrections.push({ businessId: b.id, kind: verify === "needs_update" ? "correction" : "different_location", before, after: { ...apply, ...(d.contact ? { contact: d.contact } : {}) }, reason: d.reason ?? null, employeeId: e.id, reportId, status: "pending" });
  }
  // Participation — a confirmed participant is never undone by a caller; the change goes to the admin to approve.
  if (outcome === "confirmed" && b.participation !== "confirmed") {
    Object.assign(set, { participation: "confirmed", confirmedAt: new Date(), confirmedBy: e.id, confirmedReportId: reportId, confirmationNotes: notes || null });
  } else if (outcome === "interested" && (b.participation === "none" || b.participation === "declined")) set.participation = "interested";
  else if (outcome === "declined" || outcome === "do_not_contact") {
    if (b.participation === "confirmed") corrections.push({ businessId: b.id, kind: "participation_change", before: { participation: "confirmed" }, after: { participation: "declined", outcome }, employeeId: e.id, reportId, status: "pending", reason: "A later call says the business no longer wants to take part." });
    else set.participation = "declined";
  }
  await db.update(coBusinesses).set(set as Partial<typeof coBusinesses.$inferInsert>).where(eq(coBusinesses.id, b.id));
  if (corrections.length) await db.insert(coCorrections).values(corrections);

  // ── Follow-ups ──
  const open = await db.select({ id: coFollowUps.id }).from(coFollowUps).where(and(eq(coFollowUps.businessId, b.id), eq(coFollowUps.status, "scheduled")));
  if (open.length) await db.update(coFollowUps).set(followUp ? { status: "rescheduled", completedReportId: reportId } : { status: "completed", completedAt: new Date(), completedReportId: reportId })
    .where(inArray(coFollowUps.id, open.map((o) => o.id)));
  if (followUp && callbackAt) {
    await db.insert(coFollowUps).values({ businessId: b.id, campaignId: b.campaignId, employeeId: e.id, reportId, dueAt: callbackAt,
      reason: f(form, "fuReason", 300) || OUTCOMES[outcome], contact: contactName || dm || null, phone: alt || b.phone, priority: f(form, "fuPriority", 10) === "high" ? "high" : "normal" });
  }

  // ── Confirmed → delivery list ──
  if (outcome === "confirmed") {
    const inst = [placementDetails.instructions, placementDetails.special].filter(Boolean).join(" · ");
    await db.insert(coDeliveries).values({ businessId: b.id, campaignId: b.campaignId, notes: inst || null }).onConflictDoNothing();
  }

  // ── Promotional permission (separate from participation; never auto-published) ──
  if (promo !== "not_discussed") {
    const cur = await db.query.coPromotions.findFirst({ where: eq(coPromotions.businessId, b.id) });
    const locked = cur && (cur.status === "approved" || cur.status === "published");
    if (locked && promo !== "granted") {
      await db.insert(coCorrections).values({ businessId: b.id, kind: "promo_change", before: { status: cur!.status }, after: { promo }, employeeId: e.id, reportId, status: "pending", reason: "A later call changed the promotional answer." });
    } else if (!locked) {
      const status = promo === "granted" ? "review" : promo === "pending" ? "pending" : cur && (cur.status === "review" || cur.status === "granted") ? "withdrawn" : "not_authorized";
      const vals = {
        businessId: b.id, campaignId: b.campaignId, status, reportId, updatedAt: new Date(),
        repName: promoDetails.repName ?? null, repPosition: promoDetails.repPosition ?? null, permissionDate: promoDetails.date ?? (promo === "granted" ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()) : null),
        publicName: promoDetails.publicName || set.name as string || b.name, street: promoDetails.street || (set.street as string) || b.street, suite: promoDetails.suite || (set.suite as string) || b.suite,
        city: promoDetails.city || (set.city as string) || b.city, state: promoDetails.state || (set.state as string) || b.state, zip: promoDetails.zip || (set.zip as string) || b.zip,
        phone: promoDetails.phone || (set.phone as string) || b.phone, website: promoDetails.website || b.website, instagram: promoDetails.instagram || b.instagram, facebook: promoDetails.facebook || b.facebook,
        description: promoDetails.description ?? null, preferences: promoDetails.preferences ?? null,
        logoOk: perms.logo, storefrontOk: perms.storefront, interiorOk: perms.interior, providedPhotosOk: perms.provided,
      };
      await db.insert(coPromotions).values(vals).onConflictDoUpdate({ target: coPromotions.businessId, set: vals });
    }
  }

  const { logActivity } = await import("@/lib/log");
  await logActivity({ actorUserId: null, action: "co.call_report", targetType: "co_business", targetId: b.id, after: { reportNo, employee: e.employeeNo, outcome, placement, promo, followUp } }).catch(() => undefined);
  const nextId = opts.sheet ? null : await nextFor(e.id, b.id);
  return { ok: `Call report ${reportNo} saved.`, reportNo, nextId, listDone: !nextId };
}

/** The next business on the caller's list that has no report yet (after this one, then from the top). */
export async function nextFor(employeeId: string, currentId: string) {
  const list = await myList(employeeId);
  const i = list.findIndex((x) => x.id === currentId);
  const after = list.slice(i + 1).find((x) => !x.done) ?? list.slice(0, Math.max(0, i)).find((x) => !x.done);
  return after?.id ?? null;
}

