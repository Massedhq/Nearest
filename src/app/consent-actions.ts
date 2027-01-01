"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, bookings, consentForms, consentResponses } from "@/db";
import { requireBooker } from "@/lib/student";
import { inbox } from "@/lib/inbox";
import { sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/public/site";
import {
  CONSENT_VERSION, SIGNABLE, agreements, cleanAnswers, formsForBooking, minorInfo, proShownName, questionsFor, responseByGuardianToken, risksFor, signatureProblem,
} from "@/lib/consent";
import type { FormState } from "@/components/ActionForm";

async function who() {
  const h = await headers();
  return { ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null, userAgent: (h.get("user-agent") ?? "").slice(0, 300) || null };
}

async function myBookingForm(bookingId: string, formId: string) {
  const { user } = await requireBooker();
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, bookingId), eq(bookings.studentId, user.id)) });
  if (!b) return null;
  const f = (await formsForBooking(b)).find((x) => x.id === formId);
  if (!f) return null;
  return { user, b, f };
}

async function tellPro(b: { id: string; proId: string; serviceName: string }, title: string) {
  await inbox(b.proId, { kind: "consent_signed", title, body: `${b.serviceName} — open the appointment to read the answers.`, href: `/pro/appointments/${b.id}`, refId: `consent:${b.id}` });
}

/** The client signs their own consent form (18+). */
export async function signConsent(_: FormState, form: FormData): Promise<FormState> {
  const bookingId = String(form.get("bookingId") ?? ""), formId = String(form.get("formId") ?? "");
  const found = await myBookingForm(bookingId, formId);
  if (!found) return { error: "This form isn't on your booking." };
  const { user, b, f } = found;
  if (!SIGNABLE.includes(b.status) || b.finishedAt) return { error: "This appointment is no longer open for forms." };
  const m = await minorInfo(user.id);
  if (m.minor) return { error: "Because you're under 18, your parent or guardian signs this form." };
  const res = cleanAnswers(questionsFor(f), form);
  if ("error" in res) return { error: res.error };
  const pro = await proShownName(b.proId);
  const ags = agreements({ risks: risksFor(f.templateKey) }, pro, null);
  if (form.get("agree1") !== "on" || form.get("agree2") !== "on") return { error: "Tick both boxes to agree." };
  const printed = String(form.get("printed") ?? "").trim().slice(0, 120), signature = String(form.get("signature") ?? "");
  const sp = signatureProblem(signature, printed); if (sp) return { error: sp };
  const w = await who();
  const vals = {
    bookingId: b.id, formId: f.id, proId: b.proId, clientId: user.id, templateKey: f.templateKey, title: f.title, version: CONSENT_VERSION,
    answers: res.answers, agreed: ags, status: "signed", signer: "self", signerName: printed, signerRelationship: null, signature, signedAt: new Date(),
    ip: w.ip, userAgent: w.userAgent, guardianTokenHash: null,
  };
  await db.insert(consentResponses).values(vals).onConflictDoUpdate({ target: [consentResponses.bookingId, consentResponses.formId], set: vals });
  await tellPro(b, `${user.firstName ?? "Your client"} signed the ${f.title.toLowerCase()}`);
  revalidatePath(`/bookings/${b.id}`);
  redirect(`/bookings/${b.id}?form=signed`);
}

/** Under 18: email the parent/guardian on file a link to fill out and sign the form. */
export async function sendConsentToGuardian(form: FormData) {
  const bookingId = String(form.get("bookingId") ?? ""), formId = String(form.get("formId") ?? "");
  const found = await myBookingForm(bookingId, formId);
  if (!found) redirect(`/bookings/${bookingId}`);
  const { user, b, f } = found;
  const m = await minorInfo(user.id);
  if (!m.minor || !m.guardianEmail || !SIGNABLE.includes(b.status)) redirect(`/bookings/${b.id}/consent/${f.id}?err=guardian`);
  const prev = await db.query.consentResponses.findFirst({ where: and(eq(consentResponses.bookingId, b.id), eq(consentResponses.formId, f.id)) });
  if (prev?.status === "signed") redirect(`/bookings/${b.id}`);
  if (prev?.guardianSentAt && Date.now() - prev.guardianSentAt.getTime() < 2 * 60_000) redirect(`/bookings/${b.id}/consent/${f.id}?sent=1`);
  const { randomBytes, createHash } = await import("node:crypto");
  const token = randomBytes(24).toString("hex");
  const vals = {
    bookingId: b.id, formId: f.id, proId: b.proId, clientId: user.id, templateKey: f.templateKey, title: f.title, version: CONSENT_VERSION,
    status: "pending_guardian", signer: "guardian", guardianEmail: m.guardianEmail, guardianTokenHash: createHash("sha256").update(token).digest("hex"), guardianSentAt: new Date(),
  };
  await db.insert(consentResponses).values(vals).onConflictDoUpdate({ target: [consentResponses.bookingId, consentResponses.formId], set: vals });
  const pro = await proShownName(b.proId);
  await sendEmail({
    to: m.guardianEmail, subject: `Please sign ${m.first}'s consent form — Nearest`, eyebrow: "Nearest", heading: `${m.first} booked ${b.serviceName}`,
    lines: [`${pro} needs a short consent form before ${m.first}'s appointment: a few health questions and your signature. It takes about 2 minutes.`, "Because they're under 18, a parent or legal guardian answers and signs. Only the professional and Nearest can see the answers."],
    button: { label: "Fill out and sign", url: `${SITE_URL}/consent/${token}` },
  }).catch(() => null);
  redirect(`/bookings/${b.id}/consent/${f.id}?sent=1`);
}

/** The parent/guardian fills out and signs from the emailed link (no account needed). */
export async function signConsentAsGuardian(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const r = await responseByGuardianToken(token);
  if (!r || r.status !== "pending_guardian") return { error: "This link was already used or is no longer active." };
  const b = await db.query.bookings.findFirst({ where: eq(bookings.id, r.bookingId) });
  const f = r.formId ? await db.query.consentForms.findFirst({ where: eq(consentForms.id, r.formId) }) : null;
  if (!b || !f || !SIGNABLE.includes(b.status) || b.finishedAt) return { error: "This appointment is no longer open for forms." };
  const res = cleanAnswers(questionsFor(f), form);
  if ("error" in res) return { error: res.error };
  const relationship = String(form.get("relationship") ?? "").trim().slice(0, 60);
  if (!relationship) return { error: "Tell us your relationship to the student." };
  if (form.get("agree1") !== "on" || form.get("agree2") !== "on") return { error: "Tick both boxes to agree." };
  const printed = String(form.get("printed") ?? "").trim().slice(0, 120), signature = String(form.get("signature") ?? "");
  const sp = signatureProblem(signature, printed); if (sp) return { error: sp };
  const m = await minorInfo(r.clientId);
  const pro = await proShownName(b.proId);
  const w = await who();
  const [done] = await db.update(consentResponses).set({
    answers: res.answers, agreed: agreements({ risks: risksFor(f.templateKey) }, pro, m.first), status: "signed", signerName: printed, signerRelationship: relationship,
    signature, signedAt: new Date(), ip: w.ip, userAgent: w.userAgent, guardianTokenHash: null, version: CONSENT_VERSION,
  }).where(and(eq(consentResponses.id, r.id), eq(consentResponses.status, "pending_guardian"))).returning();
  if (!done) return { error: "This link was already used." };
  await inbox(r.clientId, { kind: "consent_signed", title: "Your consent form is signed", body: `Your parent or guardian signed the form for ${b.serviceName}.`, href: `/bookings/${b.id}` });
  await tellPro(b, `${m.first}'s parent or guardian signed the ${f.title.toLowerCase()}`);
  return { ok: "Thank you — the form is signed. You can close this page." };
}
