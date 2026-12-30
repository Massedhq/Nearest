"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { db, growthPartners, growthSignatures, growthNotices } from "@/db";
import { getViewer } from "@/lib/viewer";
import { partnerForUser, docsToSign, currentDocs, notifyPartner, sha, getRules } from "@/lib/growth/core";
import { LEVEL_NAME, usd } from "@/lib/growth/rules";
import { logActivity } from "@/lib/log";

type S = { error?: string; ok?: string };
const CONSENT = "I agreed to sign electronically, read each agreement to the end, and agreed to be bound by it.";

async function me() {
  const viewer = await getViewer();
  const p = await partnerForUser(viewer?.user?.id);
  if (!viewer?.user || !p) throw new Error("Sign in to your partner account.");
  return { viewer, user: viewer.user, p };
}

async function audit() {
  const h = await headers();
  return { ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null, userAgent: (h.get("user-agent") ?? "").slice(0, 300) || null };
}

const sameName = (typed: string, first: string, last: string) => {
  const t = typed.toLowerCase().replace(/\s+/g, " ").trim();
  return t.includes(first.toLowerCase().trim()) && t.includes(last.toLowerCase().trim()) && t.length >= 4;
};
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

/** Sign every required agreement that's waiting. Turns an approved partner active (links on). */
export async function signAgreements(_: S, form: FormData): Promise<S> {
  const { viewer, p } = await me();
  if (!["approved", "active"].includes(p.status)) return { error: "Your account isn't approved yet." };
  const need = await docsToSign(p.id);
  if (!need.length) return { ok: "You're all signed." };
  const ids = String(form.get("docs") ?? "").split(",").filter(Boolean);
  if (need.some((d) => !ids.includes(d.id))) return { error: "A newer version of an agreement was just published. Reload the page and review it." };
  if (form.get("esign") !== "on") return { error: "Agree to sign electronically first." };
  if (form.get("agree") !== "on") return { error: "Confirm you've read and agree to every agreement." };
  const printed = String(form.get("printedName") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!sameName(printed, p.legalFirst, p.legalLast)) return { error: `Type your full legal name (${p.legalFirst} ${p.legalLast}).` };
  const signature = String(form.get("signature") ?? "");
  if (!PNG.test(signature) || signature.length > 300_000) return { error: "Sign in the box with your finger or mouse." };
  const a = await audit();
  await db.insert(growthSignatures).values(need.map((d) => ({
    partnerId: p.id, docId: d.id, docKey: d.key, version: d.version, printedName: printed, signature, consent: CONSENT, bodyHash: sha(d.body), ip: a.ip, userAgent: a.userAgent, clerkUserId: viewer.clerkUserId,
  }))).onConflictDoNothing();
  if ((await docsToSign(p.id)).length) return { error: "Something didn't save. Try again." };
  const first = p.status === "approved";
  if (first) await db.update(growthPartners).set({ status: "active", activatedAt: p.activatedAt ?? new Date(), levelSince: p.levelSince ?? new Date(), updatedAt: new Date() }).where(and(eq(growthPartners.id, p.id), eq(growthPartners.status, "approved")));
  await logActivity({ actorUserId: p.userId, action: "growth.signed", targetType: "growth_partner", targetId: p.id, after: { docs: need.map((d) => `${d.key}@${d.version}`), ip: a.ip } });
  await notifyPartner(p, { ref: `signed:${need.map((d) => d.id).join(",").slice(0, 90)}`, title: first ? "You're an active Growth Partner" : "Thanks — your agreements are up to date", body: first ? "Your referral links and QR codes are on. Signed copies are in your Agreement Center." : "Your links are on again. Signed copies are in your Agreement Center.", href: "/growth/dashboard?tab=links" });
  revalidatePath("/growth/dashboard");
  return { ok: first ? "Signed. Your links are ready." : "Signed." };
}

/** After Nearest approves a promotion: sign the level addendum → the new rate applies to referrals made from now on. */
export async function signAddendum(_: S, form: FormData): Promise<S> {
  const { viewer, p } = await me();
  if (!p.pendingLevel || p.status !== "active") return { error: "There's no promotion waiting." };
  const doc = (await currentDocs()).find((d) => d.key === `level${p.pendingLevel}`);
  if (!doc) return { error: "The updated agreement isn't published yet. Nearest will let you know." };
  if (form.get("agree") !== "on") return { error: "Confirm you agree to the updated agreement." };
  const printed = String(form.get("printedName") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!sameName(printed, p.legalFirst, p.legalLast)) return { error: `Type your full legal name (${p.legalFirst} ${p.legalLast}).` };
  const signature = String(form.get("signature") ?? "");
  if (!PNG.test(signature) || signature.length > 300_000) return { error: "Sign in the box with your finger or mouse." };
  const a = await audit();
  await db.insert(growthSignatures).values({ partnerId: p.id, docId: doc.id, docKey: doc.key, version: doc.version, printedName: printed, signature, consent: CONSENT, bodyHash: sha(doc.body), ip: a.ip, userAgent: a.userAgent, clerkUserId: viewer.clerkUserId }).onConflictDoNothing();
  const level = p.pendingLevel;
  const [done] = await db.update(growthPartners).set({ level, levelSince: new Date(), pendingLevel: null, updatedAt: new Date() }).where(and(eq(growthPartners.id, p.id), eq(growthPartners.pendingLevel, level))).returning();
  if (!done) return { error: "This promotion was already completed." };
  const rules = await getRules();
  await logActivity({ actorUserId: p.userId, action: "growth.promoted", targetType: "growth_partner", targetId: p.id, before: { level: p.level }, after: { level, doc: `${doc.key}@${doc.version}` } });
  await notifyPartner(p, { ref: `promoted:${level}`, title: `You're now a ${LEVEL_NAME[level]}`, body: `New referrals from today earn ${usd(rules.rates[level - 1])} per side. Existing referrals keep their original rate.`, href: "/growth/dashboard?tab=growth" });
  revalidatePath("/growth/dashboard");
  return { ok: `Welcome to ${LEVEL_NAME[level]}.` };
}

export async function setFocus(form: FormData) {
  const { p } = await me();
  const focus = String(form.get("focus") ?? "");
  if (!["pro", "customer", "both"].includes(focus)) return;
  await db.update(growthPartners).set({ focus, updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
  revalidatePath("/growth/dashboard");
}

export async function saveProfile(_: S, form: FormData): Promise<S> {
  const { p } = await me();
  const display = String(form.get("display") ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (display.length < 2) return { error: "Enter a display name." };
  const socials: Record<string, string> = {};
  for (const k of ["instagram", "tiktok", "facebook", "youtube"]) { const v = String(form.get(k) ?? "").trim().slice(0, 120).replace(/^https?:\/\/(www\.)?/i, ""); if (v) socials[k] = v; }
  const website = String(form.get("website") ?? "").trim().slice(0, 200);
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website)) return { error: "The website must start with https://" };
  const notify = { referrals: form.get("n_referrals") === "on", statements: form.get("n_statements") === "on" };
  await db.update(growthPartners).set({ displayName: display, socials, website: website || null, notify, updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
  revalidatePath("/growth/dashboard");
  return { ok: "Saved." };
}

/** Optional, separate from the agreements: may Nearest use my photo in promotions? Signing yes records the consent document. */
export async function setPhotoConsent(_: S, form: FormData): Promise<S> {
  const { viewer, p } = await me();
  const yes = form.get("yes") === "1";
  if (!yes) {
    await db.update(growthPartners).set({ photoPromoOk: false, photoPromoAt: new Date(), updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
    await logActivity({ actorUserId: p.userId, action: "growth.photo_consent", targetType: "growth_partner", targetId: p.id, after: { ok: false } });
    revalidatePath("/growth/dashboard");
    return { ok: "Withdrawn. Nearest won't use your photo in new promotions." };
  }
  const doc = (await currentDocs()).find((d) => d.key === "photo");
  if (!doc) return { error: "This consent isn't available right now." };
  const printed = String(form.get("printedName") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!sameName(printed, p.legalFirst, p.legalLast)) return { error: `Type your full legal name (${p.legalFirst} ${p.legalLast}).` };
  const a = await audit();
  await db.insert(growthSignatures).values({ partnerId: p.id, docId: doc.id, docKey: doc.key, version: doc.version, printedName: printed, signature: "typed", consent: "I typed my legal name to agree to this optional consent.", bodyHash: sha(doc.body), ip: a.ip, userAgent: a.userAgent, clerkUserId: viewer.clerkUserId })
    .onConflictDoNothing();
  await db.update(growthPartners).set({ photoPromoOk: true, photoPromoAt: new Date(), updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
  await logActivity({ actorUserId: p.userId, action: "growth.photo_consent", targetType: "growth_partner", targetId: p.id, after: { ok: true } });
  revalidatePath("/growth/dashboard");
  return { ok: "Thank you — saved." };
}

export async function markNoticesRead() {
  const { p } = await me();
  await db.update(growthNotices).set({ readAt: new Date() }).where(and(eq(growthNotices.partnerId, p.id), isNull(growthNotices.readAt)));
  revalidatePath("/growth/dashboard");
}

/** Connect or update the payout account (Stripe: bank account or debit card; Stripe collects identity + tax info). */
export async function startGrowthPayouts() {
  const { user, p } = await me();
  if (p.status !== "active") redirect("/growth/dashboard?tab=payouts");
  const { stripe } = await import("@/lib/stripe");
  const { createPayoutAccount } = await import("@/lib/stripe-connect");
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  let url = "/growth/dashboard?tab=payouts&payout=error";
  try {
    let acct = p.stripeAccountId;
    if (acct) {
      try { await stripe().accounts.retrieve(acct); } catch (e) {
        if (/No such account/i.test((e as Error).message)) { acct = null; await db.update(growthPartners).set({ stripeAccountId: null, payoutsEnabled: false, payoutDestination: null }).where(eq(growthPartners.id, p.id)); } else throw e;
      }
    }
    if (!acct) {
      const a = await createPayoutAccount({ email: p.email, metadata: { growthPartnerId: p.id, kind: "nearest_growth_partner" }, prefill: {
        firstName: p.legalFirst, lastName: p.legalLast, email: p.email, phone: p.phone || user.phone,
        url: process.env.APP_URL || "https://usenearest.com", productDescription: "Referral commissions from the Nearest Growth Partner program (usenearest.com).",
      } });
      acct = a.id;
      await db.update(growthPartners).set({ stripeAccountId: acct }).where(eq(growthPartners.id, p.id));
    }
    url = p.payoutsEnabled && p.stripeAccountId === acct
      ? (await stripe().accounts.createLoginLink(acct)).url
      : (await stripe().accountLinks.create({ account: acct, refresh_url: `${base}/growth/dashboard?tab=payouts`, return_url: `${base}/growth/dashboard?tab=payouts&stripe=return`, type: "account_onboarding" })).url;
  } catch (e) { console.error("Growth Stripe connect failed", e); }
  redirect(url);
}

/** The partner ends their own partnership (earned commissions are still paid as the agreements say). */
export async function leaveProgram(_: S, form: FormData): Promise<S> {
  const { p } = await me();
  if (form.get("sure") !== "on") return { error: "Tick the box to confirm." };
  if (["terminated", "declined"].includes(p.status)) return { error: "Your partnership has already ended." };
  await db.update(growthPartners).set({ status: "terminated", terminatedAt: new Date(), statusNote: "Ended by the partner", updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
  await logActivity({ actorUserId: p.userId, action: "growth.left", targetType: "growth_partner", targetId: p.id, before: { status: p.status }, after: { status: "terminated" } });
  revalidatePath("/growth/dashboard");
  return { ok: "Your partnership has ended. Commissions you already earned are still paid as your agreements say." };
}

