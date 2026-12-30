"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, growthPartners, growthStates, growthInvites, growthCommissions, growthPayouts, growthDocs, growthReferrals, growthMaterials } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { getRules, saveRules, newCode, newToken, notifyPartner, capacityFor, ensureGrowth, tryApprove } from "@/lib/growth/core";
import { sendPayout, retryPayout, runGrowth } from "@/lib/growth/engine";
import { cleanRules, LEVEL_NAME, usd } from "@/lib/growth/rules";
import { parseExpiry } from "@/lib/invite-expiry";

const back = (tab: string, msg: string, extra = ""): never => redirect(`/admin/growth?tab=${tab}${extra}&msg=${encodeURIComponent(msg)}`);
const backTo = (id: string, msg: string): never => redirect(`/admin/growth/${id}?msg=${encodeURIComponent(msg)}`);
const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const done = () => { revalidatePath("/admin/growth"); revalidatePath("/growth/dashboard"); };
const log = (actor: string, action: string, targetId: string | null, before?: unknown, after?: unknown) =>
  logActivity({ actorUserId: actor, action: `growth.${action}`, targetType: "growth_partner", targetId: targetId ?? undefined, before: before as Record<string, unknown> | undefined, after: after as Record<string, unknown> | undefined });

async function partner(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return (await db.query.growthPartners.findFirst({ where: eq(growthPartners.id, id) })) ?? null;
}

// ─── Spots & states ───

/** Change how many founding spots a state has (or open/close it). Never removes anyone already approved. */
export async function saveStateSpots(form: FormData) {
  const { user } = await requireMainOwner();
  await ensureGrowth();
  const state = str(form, "state", 2).toUpperCase();
  const capacity = Math.round(Number(form.get("capacity")));
  const open = form.get("open") === "on";
  if (!/^[A-Z]{2}$/.test(state)) back("overview", "Choose a state.");
  if (!Number.isFinite(capacity) || capacity < 0 || capacity > 100000) back("overview", "Enter a number of spots from 0 to 100,000.");
  const before = await db.query.growthStates.findFirst({ where: eq(growthStates.state, state) });
  await db.insert(growthStates).values({ state, capacity, open, authorizedBy: user.id })
    .onConflictDoUpdate({ target: growthStates.state, set: { capacity, open } });
  await log(user.id, before ? "state_updated" : "state_authorized", null, before ?? null, { state, capacity, open });
  const cap = await capacityFor(state);
  done();
  back("overview", before ? `${state}: ${capacity} spots${open ? "" : " (closed)"}.${cap.taken > capacity ? ` ${cap.taken} partners already hold spots — nobody is removed, new approvals wait until there's room.` : ""}` : `${state} is authorized with ${capacity} spots.`);
}

// ─── Invitations ───

export async function createGrowthInvite(form: FormData) {
  const { user } = await requireMainOwner();
  const exp = parseExpiry(form);
  if ("error" in exp) back("invites", exp.error);
  const label = str(form, "label", 80);
  const email = str(form, "email", 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back("invites", "That email doesn't look right.");
  const maxUses = Math.min(500, Math.max(1, Math.round(Number(form.get("uses")) || 1)));
  const token = newToken();
  const [inv] = await db.insert(growthInvites).values({ token, label, email: email || null, maxUses, expiresAt: (exp as { at: Date }).at, createdBy: user.id }).returning();
  await log(user.id, "invite_created", null, null, { id: inv.id, label, email: email || null, maxUses, expiresAt: inv.expiresAt });
  done();
  back("invites", "Invitation link made — copy it below.");
}

export async function revokeGrowthInvite(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  await db.update(growthInvites).set({ status: "revoked" }).where(eq(growthInvites.id, id));
  await log(user.id, "invite_revoked", null, null, { id });
  done();
  back("invites", "Invitation turned off.");
}

// ─── Partner status ───

export async function approveGrowthPartner(form: FormData) {
  const { user } = await requireMainOwner();
  const p = await partner(str(form, "id", 40));
  if (!p || !["pending", "waitlisted", "declined"].includes(p.status)) back("applications", "This account can't be approved.");
  const code = p!.code ?? (await newCode());
  const okay = await tryApprove(p!.id, user.id, p!.state, code);
  if (!okay) back("applications", `No spot available in ${p!.state}. Add spots or authorize the state first, then approve.`);
  await log(user.id, "approved", p!.id, { status: p!.status }, { status: "approved", code });
  await notifyPartner(p!, { ref: "approved", title: "You're approved as a Nearest Growth Partner", body: "Sign your agreements in your dashboard to turn on your referral links and QR codes.", href: "/growth/dashboard?tab=agreements" });
  done();
  back("applications", `${p!.displayName} approved.`);
}

export async function setGrowthStatus(form: FormData) {
  const { user } = await requireMainOwner();
  const p = await partner(str(form, "id", 40));
  const to = str(form, "to", 20);
  const note = str(form, "note", 300) || null;
  if (!p) back("partners", "Partner not found.");
  const now = new Date();
  if (to === "declined" && ["pending", "waitlisted"].includes(p!.status)) {
    await db.update(growthPartners).set({ status: "declined", statusNote: note, updatedAt: now }).where(eq(growthPartners.id, p!.id));
    await notifyPartner(p!, { ref: `declined:${now.getTime()}`, title: "About your Growth Partner account", body: `Nearest isn't able to approve your account right now.${note ? ` ${note}` : ""}` });
  } else if (to === "waitlisted" && ["pending", "declined"].includes(p!.status)) {
    await db.update(growthPartners).set({ status: "waitlisted", statusNote: note, updatedAt: now }).where(eq(growthPartners.id, p!.id));
    await notifyPartner(p!, { ref: `waitlisted:${now.getTime()}`, title: "You're on the Growth Partner waitlist", body: note ?? "We'll email you if a spot opens." });
  } else if (to === "suspended" && ["active", "approved"].includes(p!.status)) {
    await db.update(growthPartners).set({ status: "suspended", suspendedAt: now, statusNote: note, updatedAt: now }).where(eq(growthPartners.id, p!.id));
    await db.execute(sql`update growth_commissions set status = 'held' where partner_id = ${p!.id} and status in ('pending','available') and payout_id is null and kind = 'commission'`);
    await notifyPartner(p!, { ref: `suspended:${now.getTime()}`, title: "Your Growth Partner account is suspended", body: `Your links are off and payouts are on hold while Nearest reviews your account.${note ? ` Reason: ${note}` : ""}` });
  } else if (to === "active" && p!.status === "suspended") {
    await db.update(growthPartners).set({ status: "active", suspendedAt: null, statusNote: null, updatedAt: now }).where(eq(growthPartners.id, p!.id));
    await db.execute(sql`update growth_commissions set status = case when available_at <= now() then 'available' else 'pending' end where partner_id = ${p!.id} and status = 'held'`);
    await notifyPartner(p!, { ref: `reinstated:${now.getTime()}`, title: "Your Growth Partner account is active again", body: "Your links are back on." });
  } else if (to === "terminated" && !["terminated"].includes(p!.status)) {
    const forfeit = form.get("forfeit") === "on";
    await db.update(growthPartners).set({ status: "terminated", terminatedAt: now, forfeitUnpaid: forfeit, statusNote: note, updatedAt: now }).where(eq(growthPartners.id, p!.id));
    if (forfeit) {
      await db.execute(sql`update growth_payouts set status = 'cancelled', failure = 'Partnership ended' where partner_id = ${p!.id} and status = 'awaiting_approval'`);
      await db.execute(sql`update growth_commissions set status = 'reversed', reversed_at = now(), reason = 'Forfeited when the partnership ended', payout_id = null where partner_id = ${p!.id} and status in ('pending','available','held')`);
    }
    await notifyPartner(p!, { ref: `terminated:${now.getTime()}`, title: "Your Growth Partner partnership has ended", body: `${note ? `Reason: ${note}\n` : ""}${forfeit ? "Unpaid commissions connected to this decision won't be paid." : "Commissions you already earned are paid as your agreements say."}` });
  } else {
    back("partners", "That change isn't possible for this account.");
  }
  await log(user.id, `status_${to}`, p!.id, { status: p!.status }, { status: to, note, forfeit: form.get("forfeit") === "on" });
  done();
  backTo(p!.id, "Saved.");
}

/** Approve a promotion → the partner signs the level addendum, then the new rate applies to referrals made after that. */
export async function approvePromotion(form: FormData) {
  const { user } = await requireMainOwner();
  const p = await partner(str(form, "id", 40));
  if (!p || p.status !== "active" || p.level >= 3) back("promotions", "This partner can't be promoted.");
  const level = p!.level + 1;
  if (level === 3 && form.get("profit") !== "on") back("promotions", "Confirm the profitability review for Level 3.");
  await db.update(growthPartners).set({ pendingLevel: level, updatedAt: new Date() }).where(and(eq(growthPartners.id, p!.id), isNull(growthPartners.pendingLevel)));
  await log(user.id, "promotion_approved", p!.id, { level: p!.level }, { pendingLevel: level, profitabilityReview: level === 3 });
  await notifyPartner(p!, { ref: `promo-approved:${level}`, title: `Promotion approved: ${LEVEL_NAME[level]}`, body: "Sign your updated agreement in the Growth tab. The higher rate applies to referrals made after you sign.", href: "/growth/dashboard?tab=growth" });
  done();
  back("promotions", `${p!.displayName}: promotion to ${LEVEL_NAME[level]} approved — waiting for their signature.`);
}

// ─── Commission exceptions ───

export async function reverseGrowthCommission(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const reason = str(form, "reason", 200) || "Reversed by Nearest";
  const c = await db.query.growthCommissions.findFirst({ where: eq(growthCommissions.id, id) });
  if (!c) back("commissions", "Not found.");
  if (c!.status === "paid") {
    await db.insert(growthCommissions).values({ partnerId: c!.partnerId, referralId: c!.referralId, bookingId: c!.bookingId, bookingNumber: c!.bookingNumber, kind: "reversal", side: c!.side, amountCents: -c!.amountCents, rateCents: c!.rateCents, feeCents: c!.feeCents, earnedAt: new Date(), availableAt: new Date(), status: "available", reason, createdBy: user.id }).onConflictDoNothing();
  } else if (["pending", "available", "held"].includes(c!.status)) {
    await db.update(growthCommissions).set({ status: "reversed", reversedAt: new Date(), reason, payoutId: null }).where(eq(growthCommissions.id, id));
  } else back("commissions", "Already reversed.");
  await log(user.id, "commission_reversed", c!.partnerId, { id, status: c!.status, amount: c!.amountCents }, { reason });
  done();
  back("commissions", "Reversed.");
}

export async function restoreGrowthCommission(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const c = await db.query.growthCommissions.findFirst({ where: eq(growthCommissions.id, id) });
  if (!c || c.status !== "reversed" || c.amountCents <= 0) back("commissions", "Only a reversed commission can be restored.");
  await db.update(growthCommissions).set({ status: c!.availableAt <= new Date() ? "available" : "pending", reversedAt: null, reason: `Restored by Nearest (was: ${c!.reason ?? ""})`.slice(0, 200) }).where(eq(growthCommissions.id, id));
  await log(user.id, "commission_restored", c!.partnerId, { id, status: "reversed" }, { status: "restored" });
  done();
  back("commissions", "Restored.");
}

export async function addGrowthAdjustment(form: FormData) {
  const { user } = await requireMainOwner();
  const p = await partner(str(form, "id", 40));
  const cents = Math.round(Number(form.get("amount")) * 100);
  const reason = str(form, "reason", 200);
  if (!p) back("commissions", "Partner not found.");
  if (!Number.isFinite(cents) || cents === 0 || Math.abs(cents) > 100000) backTo(p!.id, "Enter an amount between -$1,000 and $1,000 (not zero).");
  if (reason.length < 3) backTo(p!.id, "Write the reason (the partner sees it).");
  const now = new Date();
  await db.insert(growthCommissions).values({ partnerId: p!.id, kind: "adjustment", side: "adjustment", amountCents: cents, earnedAt: now, availableAt: now, status: "available", reason, createdBy: user.id });
  await log(user.id, "adjustment", p!.id, null, { cents, reason });
  done();
  backTo(p!.id, `Adjustment of ${usd(cents)} added.`);
}

export async function markReferralFraud(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const reason = str(form, "reason", 200) || "Fraud review";
  const r = await db.query.growthReferrals.findFirst({ where: eq(growthReferrals.id, id) });
  if (!r) back("partners", "Referral not found.");
  await db.update(growthReferrals).set({ status: "fraud", statusNote: reason }).where(eq(growthReferrals.id, id));
  await db.execute(sql`update growth_commissions set status = 'reversed', reversed_at = now(), reason = ${reason}, payout_id = null where referral_id = ${id} and status in ('pending','available','held')`);
  await log(user.id, "referral_fraud", r!.partnerId, { referral: id, status: r!.status }, { status: "fraud", reason });
  done();
  backTo(r!.partnerId, "Referral marked as fraud and its unpaid commissions reversed.");
}

// ─── Payouts ───

export async function approveGrowthPayout(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const rules = await getRules();
  if (!rules.payoutsOn) back("payouts", "Turn payouts on in Settings first.");
  const { stripe } = await import("@/lib/stripe");
  const r = await sendPayout(id, user.id, async (amount, account, key) => (await stripe().transfers.create({ amount, currency: "usd", destination: account, metadata: { kind: "growth_payout", payoutId: id } }, { idempotencyKey: key })).id);
  await log(user.id, "payout_approved", null, null, { payout: id, result: r });
  done();
  back("payouts", r.ok ?? r.error ?? "Done.");
}

export async function retryGrowthPayout(form: FormData) {
  const { user } = await requireMainOwner();
  const r = await retryPayout(str(form, "id", 40));
  await log(user.id, "payout_retry", null, null, { payout: str(form, "id", 40), result: r });
  done();
  back("payouts", r.ok ?? r.error ?? "Done.");
}

export async function cancelGrowthPayout(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const [po] = await db.update(growthPayouts).set({ status: "cancelled", failure: "Cancelled by Nearest" }).where(and(eq(growthPayouts.id, id), eq(growthPayouts.status, "awaiting_approval"))).returning();
  if (!po) back("payouts", "Only a scheduled payout can be cancelled.");
  await db.execute(sql`update growth_commissions set payout_id = null where payout_id = ${id} and status = 'available'`);
  await log(user.id, "payout_cancelled", po!.partnerId, null, { payout: id, amount: po!.amountCents });
  done();
  back("payouts", "Cancelled — the balance carries forward.");
}

export async function runGrowthNow() {
  const { user } = await requireMainOwner();
  const r = await runGrowth();
  await log(user.id, "run_now", null, null, r);
  done();
  back("overview", `Checked: ${r.accrued} new commission${r.accrued === 1 ? "" : "s"}, ${r.matured} became available, ${r.reversed} reversed, ${r.scheduled} payout${r.scheduled === 1 ? "" : "s"} scheduled.`);
}

// ─── Settings ───

export async function saveGrowthRules(form: FormData) {
  const { user } = await requireMainOwner();
  const before = await getRules();
  const n = (k: string) => Number(form.get(k));
  const next = cleanRules({
    ...before,
    rates: [Math.round(n("r1") * 100), Math.round(n("r2") * 100), Math.round(n("r3") * 100)],
    months: n("months"), holdDays: n("holdDays"), minPayoutCents: Math.round(n("minPayout") * 100), payoutDay: n("payoutDay"),
    payoutsOn: form.get("payoutsOn") === "on", publicCustomers: form.get("publicCustomers") === "on", enrollmentOpen: form.get("enrollmentOpen") === "on",
    promo: { 2: { minMonths: n("p2m"), verified: n("p2v"), booked: n("p2b"), streak: n("p2s") }, 3: { minMonths: n("p3m"), verified: n("p3v"), booked: n("p3b"), streak: n("p3s") } },
    cookieDays: n("cookieDays"),
  });
  await saveRules(next, user.id);
  await log(user.id, "rules_saved", null, before, next);
  done();
  const rateChanged = before.rates.join() !== next.rates.join() || before.months !== next.months;
  back("settings", rateChanged ? "Saved. New rates apply only to new referrals — publish an updated Compensation agreement so partners sign the new terms." : "Saved.");
}

// ─── Agreements ───

export async function saveGrowthDoc(form: FormData) {
  const { user } = await requireMainOwner();
  const key = str(form, "key", 40);
  const title = str(form, "title", 160);
  const body = String(form.get("body") ?? "").replace(/\r/g, "").trim().slice(0, 60000);
  if (!/^[a-z0-9]{2,30}$/.test(key) || title.length < 3 || body.length < 20) back("agreements", "Add a title and the full text.");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const taken = await db.select({ v: growthDocs.version }).from(growthDocs).where(eq(growthDocs.key, key));
  let version = today; let i = 2;
  while (taken.some((t) => t.v === version)) version = `${today}-${i++}`;
  const [d] = await db.insert(growthDocs).values({ key, version, title, body, required: form.get("required") === "on", material: form.get("material") === "on", status: "draft" }).returning();
  await log(user.id, "doc_draft", null, null, { key, version, id: d.id });
  done();
  back("agreements", `Draft ${title} v${version} saved. Review it, then Publish.`, `&doc=${key}`);
}

export async function publishGrowthDoc(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const [d] = await db.update(growthDocs).set({ status: "published", publishedAt: new Date(), publishedBy: user.id }).where(and(eq(growthDocs.id, id), eq(growthDocs.status, "draft"))).returning();
  if (!d) back("agreements", "Only a draft can be published.");
  await log(user.id, "doc_published", null, null, { key: d!.key, version: d!.version, material: d!.material, required: d!.required });
  if (d!.material && d!.required && !d!.key.startsWith("level")) {
    const list = await db.select().from(growthPartners).where(inArray(growthPartners.status, ["active", "approved"]));
    for (const p of list) await notifyPartner(p, { ref: `doc:${d!.id}`, title: `Please sign the updated ${d!.title}`, body: "Nearest updated a partner agreement. Your links pause until you review and sign it. Agreements you signed before are kept.", href: "/growth/dashboard?tab=agreements" });
  }
  done();
  back("agreements", `${d!.title} v${d!.version} published.${d!.material && d!.required ? " Partners were asked to sign it." : ""}`, `&doc=${d!.key}`);
}

export async function deleteGrowthDraft(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const [d] = await db.delete(growthDocs).where(and(eq(growthDocs.id, id), eq(growthDocs.status, "draft"))).returning();
  if (d) await log(user.id, "doc_draft_deleted", null, { key: d.key, version: d.version }, null);
  done();
  back("agreements", d ? "Draft deleted." : "Only drafts can be deleted.");
}

// ─── Materials & announcements ───

export async function addGrowthMaterial(form: FormData) {
  const { user } = await requireMainOwner();
  const title = str(form, "title", 120);
  const url = str(form, "url", 600);
  if (title.length < 2) back("materials", "Give it a title.");
  if (!/^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\//i.test(url) || !url.includes(`/growth/${user.id}/material/`)) back("materials", "Upload the file first.");
  await db.insert(growthMaterials).values({ title, description: str(form, "description", 300), fileUrl: url, fileName: str(form, "fileName", 160), createdBy: user.id });
  await log(user.id, "material_added", null, null, { title, url });
  done();
  back("materials", "Added. Partners see it under Links.");
}

export async function toggleGrowthMaterial(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const m = await db.query.growthMaterials.findFirst({ where: eq(growthMaterials.id, id) });
  if (!m) back("materials", "Not found.");
  if (form.get("delete") === "1") {
    await db.delete(growthMaterials).where(eq(growthMaterials.id, id));
    try { const { del } = await import("@vercel/blob"); await del(m!.fileUrl); } catch (e) { console.error(e); }
  } else await db.update(growthMaterials).set({ active: !m!.active }).where(eq(growthMaterials.id, id));
  await log(user.id, form.get("delete") === "1" ? "material_deleted" : "material_toggled", null, { title: m!.title, active: m!.active }, null);
  done();
  back("materials", "Saved.");
}

export async function sendGrowthAnnouncement(form: FormData) {
  const { user } = await requireMainOwner();
  const title = str(form, "title", 120);
  const body = String(form.get("body") ?? "").trim().slice(0, 2000);
  const email = form.get("email") === "on";
  if (title.length < 3 || body.length < 3) back("announce", "Write a title and a message.");
  const statuses = form.get("audience") === "everyone" ? ["approved", "active", "suspended", "pending", "waitlisted"] : ["active", "approved"];
  const list = await db.select().from(growthPartners).where(inArray(growthPartners.status, statuses));
  const ref = `ann:${Date.now()}`;
  for (const p of list) await notifyPartner(p, { ref, title, body, email });
  await log(user.id, "announcement", null, null, { title, recipients: list.length, email });
  done();
  back("announce", `Sent to ${list.length} partner${list.length === 1 ? "" : "s"}.`);
}

