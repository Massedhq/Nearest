"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { db, professionalProfiles, categories, catalogServices, invitations, cities } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { sendInviteEmail, emailEnabled } from "@/lib/email";
import type { FormState } from "@/components/ActionForm";
import { inbox } from "@/lib/inbox";
import { stripe, stripeEnabled } from "@/lib/stripe";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);

// ---------- Profile review ----------
/** Approve a submitted profile — or overturn an earlier rejection (e.g. license/certificate rejections, no longer required). */
async function approveOne(id: string, actorId: string) {
  const before = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, id) });
  if (!before || !["submitted", "rejected"].includes(before.reviewStatus)) return false;
  const [row] = await db
    .update(professionalProfiles)
    .set({ reviewStatus: "approved", approvedAt: new Date(), reviewNote: null, searchable: true })
    .where(and(eq(professionalProfiles.userId, id), inArray(professionalProfiles.reviewStatus, ["submitted", "rejected"])))
    .returning();
  if (!row) return false;
  const overturned = before.reviewStatus === "rejected";
  await inbox(id, { kind: "approved", title: "You're approved on Nearest", body: "Students can find you once your ID check is done — check the Go live card on Today.", href: "/pro/home" });
  try {
    const { users } = await import("@/db");
    const u = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (u?.email) {
      const { sendEmail } = await import("@/lib/email");
      await sendEmail({ to: u.email, subject: "You're approved on Nearest", eyebrow: "Nearest", heading: `${u.firstName ?? "Hi"}, your profile is approved.`,
        lines: [overturned ? "We took another look at your profile and approved it — nothing else is needed for licenses or certificates." : "Your profile is approved.", "Open Nearest to see anything left before students can book you."],
        button: { label: "Open Nearest", url: `${process.env.APP_URL || "https://www.usenearest.com"}/pro/home` } });
    }
  } catch (e) { console.error("approval email", e); }
  try { await (await import("@/lib/class-series")).promoteHolds(id); } catch (e) { console.error("class holds", e); } // free class
  await logActivity({ actorUserId: actorId, action: overturned ? "pro.rejection_overturned" : "pro.approved", targetType: "professional", targetId: row.businessName ?? id, before: before.reviewStatus, after: "approved" });
  return true;
}

export async function approvePro(form: FormData) {
  const { user } = await requireAdmin();
  await approveOne(str(form, "userId", 40), user.id);
  revalidatePath("/admin", "layout");
}

/** Approve every rejected profile at once (owners). */
export async function approveAllRejected(form: FormData) {
  const { user } = await requireAdmin({ owner: true });
  if (form.get("confirm") !== "on") return;
  const rows = await db.select({ id: professionalProfiles.userId }).from(professionalProfiles).where(eq(professionalProfiles.reviewStatus, "rejected"));
  for (const r of rows) await approveOne(r.id, user.id);
  revalidatePath("/admin", "layout");
}

export async function rejectPro(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const id = str(form, "userId", 40);
  const note = str(form, "note", 500);
  if (!note) return { error: "Tell the professional what to change." };
  const [row] = await db
    .update(professionalProfiles)
    .set({ reviewStatus: "rejected", reviewNote: note, searchable: false })
    .where(and(eq(professionalProfiles.userId, id), eq(professionalProfiles.reviewStatus, "submitted")))
    .returning();
  if (row) await inbox(id, { kind: "review", title: "Changes needed on your profile", body: note, href: "/pro/setup/review" });
  if (row) await (await import("@/lib/sent-back")).emailSentBack(id, "profile", note, "Fix my profile", "/pro/setup/review");
  if (row) await logActivity({ actorUserId: user.id, action: "pro.changes_requested", targetType: "professional", targetId: row.businessName ?? id, before: "submitted", after: note });
  revalidatePath("/admin", "layout");
  return { ok: "Sent back with your note." };
}


// ---------- Marketplace catalog ----------
export async function addCategory(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin({ owner: true });
  const name = str(form, "name", 40);
  if (!name) return { error: "Enter a category name." };
  const licenseLabel = str(form, "licenseLabel", 120) || null;
  const [row] = await db.insert(categories).values({ name, licenseRequired: !!licenseLabel, licenseLabel, sort: 100 }).onConflictDoNothing().returning();
  if (!row) return { error: "That category already exists." };
  await logActivity({ actorUserId: user.id, action: "category.added", targetType: "category", targetId: name, after: { licenseLabel } });
  revalidatePath("/admin/marketplace");
  return { ok: `${name} added.` };
}

export async function updateCategory(form: FormData) {
  const { user } = await requireAdmin({ owner: true });
  const id = Number(form.get("id"));
  const cat = await db.query.categories.findFirst({ where: eq(categories.id, id) });
  if (!cat) return;
  const field = str(form, "field", 20);
  const patch = field === "license" ? { licenseRequired: !cat.licenseRequired } : field === "active" ? { active: !cat.active } : null;
  if (!patch) return;
  await db.update(categories).set(patch).where(eq(categories.id, id));
  await logActivity({ actorUserId: user.id, action: `category.${field}`, targetType: "category", targetId: cat.name, before: field === "license" ? cat.licenseRequired : cat.active, after: Object.values(patch)[0] });
  revalidatePath("/admin/marketplace");
}

export async function addCatalogService(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireAdmin({ owner: true });
  const categoryId = Number(form.get("categoryId"));
  const name = str(form, "name", 60);
  if (!categoryId || !name) return { error: "Choose a category and enter a service name." };
  const [row] = await db.insert(catalogServices).values({ categoryId, name, sort: 100 }).onConflictDoNothing().returning();
  if (!row) return { error: "That service is already listed." };
  await logActivity({ actorUserId: user.id, action: "service.added", targetType: "catalog_service", targetId: name });
  revalidatePath("/admin/marketplace");
  return { ok: `${name} added.` };
}

// ---------- Invite emails ----------
export async function emailInvite(form: FormData) {
  const { user } = await requireAdmin();
  const id = str(form, "id", 40);
  const inv = await db
    .select({ i: invitations, city: cities.name })
    .from(invitations)
    .leftJoin(cities, eq(cities.id, invitations.cityId))
    .where(and(eq(invitations.id, id), eq(invitations.status, "invited")))
    .limit(1);
  const hit = inv[0];
  if (!hit || !hit.i.contact.includes("@")) return;
  if (!emailEnabled()) redirect(`/admin/founding?resent=${hit.i.code}&emailed=0`);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const res = await sendInviteEmail({
    to: hit.i.contact,
    name: hit.i.name,
    city: hit.city,
    code: hit.i.code,
    link: `${origin}/pro/invite/${hit.i.code}`,
    kind: hit.i.kind,
    rateCents: hit.i.rateCents,
    expires: (await import("@/lib/invite-expiry")).expiryLabel(hit.i.expiresAt),
  });
  await logActivity({ actorUserId: user.id, action: res.sent ? "invite.emailed" : "invite.email_failed", targetType: "invitation", targetId: hit.i.code, after: res.sent ? hit.i.contact : res.reason });
  revalidatePath("/admin/founding");
  redirect(`/admin/founding?resent=${hit.i.code}&emailed=${res.sent ? 1 : 0}`);
}

/** Pause / resume a professional's listing (admin). Hides them from students without touching their own settings. */
export async function toggleListingPause(form: FormData) {
  const { user } = await requireAdmin();
  const id = String(form.get("userId"));
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, id) });
  if (!p) return;
  const pausing = !p.listingPausedAt;
  await db.update(professionalProfiles).set({ listingPausedAt: pausing ? new Date() : null }).where(eq(professionalProfiles.userId, id));
  await inbox(id, pausing
    ? { kind: "review", title: "Your listing was paused by Nearest", body: "Students can't find you right now. Contact hello@usenearest.com with questions.", href: "/pro/account-status" }
    : { kind: "approved", title: "Your listing is live again", href: "/pro/home" });
  await logActivity({ actorUserId: user.id, action: pausing ? "pro.listing_paused" : "pro.listing_resumed", targetType: "professional", targetId: p.businessName ?? id });
  revalidatePath("/admin/professionals");
}

// ---------- Memberships (billing) ----------
async function proFor(form: FormData) {
  const id = String(form.get("userId"));
  const p = await db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, id) });
  return p ?? null;
}

/** Pause or resume a professional's membership billing. Paused = no charges and hidden from students. */
export async function toggleMembershipPause(form: FormData) {
  const { user } = await requireAdmin();
  const p = await proFor(form);
  if (!p) return;
  const pausing = !p.membershipPausedAt;
  if (p.subscriptionId && stripeEnabled()) {
    await stripe().subscriptions.update(p.subscriptionId, { pause_collection: pausing ? { behavior: "void" } : "" });
  }
  await db.update(professionalProfiles).set({ membershipPausedAt: pausing ? new Date() : null }).where(eq(professionalProfiles.userId, p.userId));
  await inbox(p.userId, pausing
    ? { kind: "review", title: "Your membership is paused", body: "Nearest paused your membership — you won't be charged and students can't book you while it's paused. Questions? hello@usenearest.com", href: "/pro/payments" }
    : { kind: "approved", title: "Your membership is active again", body: "Billing has resumed and students can book you again.", href: "/pro/payments" });
  await logActivity({ actorUserId: user.id, action: pausing ? "pro.membership_paused" : "pro.membership_resumed", targetType: "professional", targetId: p.businessName ?? p.userId });
  revalidatePath("/admin", "layout");
}

/** Cancel a membership now, or at the end of the period they already paid for (and undo that). */
export async function cancelMembership(form: FormData) {
  const { user } = await requireAdmin();
  const p = await proFor(form);
  if (!p) return;
  const when = String(form.get("when")); // "now" | "end" | "undo"
  const s = p.subscriptionId && stripeEnabled() ? stripe() : null;
  if (when === "now") {
    if (s && p.subscriptionId) { try { await s.subscriptions.cancel(p.subscriptionId); } catch (e) { if (!/No such subscription|canceled/i.test((e as Error).message)) throw e; } }
    await db.update(professionalProfiles).set({ subscriptionStatus: "canceled", membershipPausedAt: null, membershipEndsAt: null }).where(eq(professionalProfiles.userId, p.userId));
    await inbox(p.userId, { kind: "review", title: "Your membership was cancelled", body: "Nearest cancelled your membership, so students can't book you. You can restart it anytime from Membership, ID & payouts.", href: "/pro/payments" });
  } else if (when === "end") {
    let endsAt = p.currentPeriodEnd ?? null;
    if (s && p.subscriptionId) {
      const sub = await s.subscriptions.update(p.subscriptionId, { cancel_at_period_end: true, pause_collection: "" });
      const end = sub.items.data[0]?.current_period_end;
      if (end) endsAt = new Date(end * 1000);
    }
    await db.update(professionalProfiles).set({ membershipEndsAt: endsAt ?? new Date(), membershipPausedAt: null }).where(eq(professionalProfiles.userId, p.userId));
    await inbox(p.userId, { kind: "review", title: "Your membership will end", body: `Nearest cancelled your membership at the end of your paid period${endsAt ? ` (${endsAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })})` : ""}. You won't be charged again.`, href: "/pro/payments" });
  } else if (when === "undo") {
    if (s && p.subscriptionId) await s.subscriptions.update(p.subscriptionId, { cancel_at_period_end: false });
    await db.update(professionalProfiles).set({ membershipEndsAt: null }).where(eq(professionalProfiles.userId, p.userId));
    await inbox(p.userId, { kind: "approved", title: "Your membership will continue", body: "The scheduled cancellation was removed.", href: "/pro/payments" });
  } else return;
  await logActivity({ actorUserId: user.id, action: `pro.membership_cancel_${when}`, targetType: "professional", targetId: p.businessName ?? p.userId });
  revalidatePath("/admin", "layout");
}
