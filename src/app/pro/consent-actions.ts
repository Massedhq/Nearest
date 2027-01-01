"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, consentForms } from "@/db";
import { requirePro } from "@/lib/pro";
import { logActivity } from "@/lib/log";
import { TEMPLATES, MAX_EXTRA, type TemplateKey } from "@/lib/consent";
import type { FormState } from "@/components/ActionForm";

/** Save one consent form: on/off, which services use it, and the pro's own extra questions. */
export async function saveConsentForm(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro({ assistant: true });
  const key = String(form.get("template") ?? "") as TemplateKey;
  const t = TEMPLATES[key];
  if (!t) return { error: "Pick a form." };
  const active = form.get("active") === "on";
  const services = [...new Set(form.getAll("services").map((s) => String(s).trim()).filter(Boolean))].slice(0, 100);
  const extra = form.getAll("extra").map((s) => String(s).trim().slice(0, 200)).filter(Boolean).slice(0, MAX_EXTRA)
    .map((text, i) => ({ id: String(i + 1), text }));
  if (active && !services.length) return { error: "Tick at least one service that uses this form, or turn it off." };
  const prev = await db.query.consentForms.findFirst({ where: and(eq(consentForms.proId, user.id), eq(consentForms.templateKey, key)) });
  await db.insert(consentForms).values({ proId: user.id, templateKey: key, title: t.title, active, services, extra })
    .onConflictDoUpdate({ target: [consentForms.proId, consentForms.templateKey], set: { active, services, extra, title: t.title, updatedAt: new Date() } });
  await logActivity({ actorUserId: user.id, action: "consent.form_saved", targetType: "consent_form", targetId: key, before: prev ? { active: prev.active, services: prev.services, extra: prev.extra.length } : null, after: { active, services, extra: extra.length } });
  revalidatePath("/pro/consent-forms");
  return { ok: active ? `${t.title} is on for ${services.length} service${services.length === 1 ? "" : "s"}.` : `${t.title} is off.` };
}
