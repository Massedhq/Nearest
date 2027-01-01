import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, consentForms, consentResponses, users, studentProfiles, bookings } from "@/db";
type Booking = typeof bookings.$inferSelect;

/**
 * Client consent forms (2026-12-31). A professional turns on ready-made consent/intake forms for the services that need
 * them (facials and peels, waxing, lashes, brows, hair color and chemical services) and can add their own questions.
 * A client with one of those services signs before check-in (and before the pro can start the service). Under 18, a
 * parent or guardian signs by email. Answers are private health information: only the booking's professional and Nearest
 * admins can open them. Change CONSENT_VERSION whenever the questions or agreement wording change.
 */
export const CONSENT_VERSION = "2026-12-31";

export type Question = { id: string; q: string; detail?: string };
export type Template = { key: TemplateKey; title: string; group: string; intro: string; questions: Question[]; risks: string };
export type TemplateKey = "facial" | "waxing" | "lashes" | "brows" | "hair_chemical";

const ALLERGY: Question = { id: "allergies", q: "Are you allergic to anything? (products, latex, fragrance, nuts, medications…)", detail: "What are you allergic to?" };
const MEDS: Question = { id: "medications", q: "Are you taking any medications right now? (including blood thinners or antibiotics)", detail: "Which ones?" };
const PREG: Question = { id: "pregnant", q: "Are you pregnant or nursing?" };
const CONDITIONS: Question = { id: "conditions", q: "Do you have a medical condition your professional should know about? (diabetes, epilepsy, autoimmune, circulation…)", detail: "Tell us about it." };
const ACCUTANE: Question = { id: "accutane", q: "Have you used Accutane (isotretinoin) in the last 6 months?" };
const RETINOL: Question = { id: "retinol", q: "Do you use retinol, retinoids (like tretinoin) or exfoliating acids (AHA/BHA)?", detail: "Which product, and how often?" };
const SKIN: Question = { id: "skin", q: "Any skin conditions in the area? (eczema, rosacea, psoriasis, cold sores, open cuts, acne flare)", detail: "Which ones?" };
const SUN: Question = { id: "sunburn", q: "Have you had a sunburn or tanning (sun or tanning bed) in the last week?" };
const REACTION: Question = { id: "reaction", q: "Have you ever had a bad reaction to this kind of service?", detail: "What happened?" };

export const TEMPLATES: Record<TemplateKey, Template> = {
  facial: {
    key: "facial", title: "Facial & peel consent", group: "Esthetics",
    intro: "These answers help your professional choose safe products for your skin.",
    questions: [ALLERGY, ACCUTANE, RETINOL, PREG, SKIN, SUN,
      { id: "procedures", q: "Have you had Botox, fillers, laser, microneedling or a peel in the last 2 weeks?", detail: "What and when?" },
      MEDS, CONDITIONS, REACTION],
    risks: "Facials, peels and exfoliation can cause redness, tingling, dryness, peeling, sensitivity, breakouts or, rarely, an allergic reaction or a change in skin color.",
  },
  waxing: {
    key: "waxing", title: "Waxing consent", group: "Esthetics",
    intro: "These answers help your professional wax safely and protect your skin.",
    questions: [ALLERGY, ACCUTANE,
      { id: "retinol", q: "Do you use retinol, retinoids or exfoliating acids on the area being waxed?", detail: "Which product?" },
      { id: "area", q: "Is the area sunburned, irritated, broken out or recently treated (laser, peel)?", detail: "Tell us about it." },
      { id: "thinners", q: "Do you take blood thinners, or bruise or bleed easily?" },
      { id: "diabetes", q: "Do you have diabetes or problems with circulation?" },
      PREG, REACTION],
    risks: "Waxing can cause redness, bumps, ingrown hairs, bruising, skin lifting, light bleeding or, rarely, a burn or an allergic reaction.",
  },
  lashes: {
    key: "lashes", title: "Lash consent", group: "Lashes",
    intro: "These answers help your professional protect your eyes and natural lashes.",
    questions: [
      { id: "glue", q: "Are you allergic or sensitive to lash adhesive, cyanoacrylate, latex or medical tape?", detail: "What happened?" },
      ALLERGY,
      { id: "eyes", q: "Do you have an eye condition right now? (infection, pink eye, dry eye, stye, irritation)", detail: "Which one?" },
      { id: "surgery", q: "Have you had eye surgery (including LASIK) in the last 6 months?" },
      { id: "contacts", q: "Do you wear contact lenses? (please remove them before your appointment)" },
      { id: "lashloss", q: "Are you losing lashes or hair, or going through chemotherapy?" },
      { id: "breathing", q: "Do you have asthma or a sensitivity to fumes?" },
      PREG, REACTION],
    risks: "Lash services can cause eye irritation, redness, watering, swelling, an allergic reaction to adhesive, or damage to natural lashes if aftercare isn't followed.",
  },
  brows: {
    key: "brows", title: "Brow lamination, tint & microblading consent", group: "Brows",
    intro: "These answers help your professional choose safe products and methods for your brows.",
    questions: [ALLERGY,
      { id: "tint", q: "Have you ever reacted to hair dye, brow tint or lamination solution?", detail: "What happened?" },
      ACCUTANE,
      { id: "retinol", q: "Do you use retinol, retinoids or exfoliating acids near your brows?", detail: "Which product?" },
      SKIN,
      { id: "thinners", q: "Do you take blood thinners, or bruise or bleed easily? (important for microblading)" },
      { id: "keloid", q: "Do you form keloids or raised scars?" },
      { id: "botox", q: "Have you had Botox or fillers near your brows in the last 2 weeks?" },
      PREG, CONDITIONS],
    risks: "Brow services can cause redness, swelling, itching, uneven color, an allergic reaction, and with microblading, scabbing, infection or scarring if aftercare isn't followed.",
  },
  hair_chemical: {
    key: "hair_chemical", title: "Hair color & chemical services consent", group: "Hair",
    intro: "These answers help your professional protect your scalp and hair.",
    questions: [
      { id: "dye", q: "Have you ever reacted to hair dye, bleach, a relaxer or a perm?", detail: "What happened?" },
      ALLERGY,
      { id: "scalp", q: "Do you have scalp irritation, cuts, sores, psoriasis or dandruff right now?", detail: "Tell us about it." },
      { id: "henna", q: "Have you used henna, box dye or metallic dyes on your hair?", detail: "What and when?" },
      { id: "recent", q: "Have you had color, bleach, a relaxer, keratin or a perm in the last 8 weeks?", detail: "What and when?" },
      { id: "breakage", q: "Is your hair breaking, shedding or very dry right now?" },
      PREG, MEDS],
    risks: "Color and chemical services can cause scalp irritation, burning, itching, dryness, breakage, a result that differs from the picture, or an allergic reaction (including to PPD in hair dye). A patch test may be recommended.",
  },
};

export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];
export const MAX_EXTRA = 10;

export function agreements(t: { risks: string }, pro: string, child: string | null) {
  if (child) return [
    `I am the parent or legal guardian of ${child}. The answers on this form are true and complete, and I will tell ${pro} before the appointment if anything changes.`,
    `${t.risks} I understand these risks and I consent to ${child} receiving the service and following ${pro}'s aftercare. ${child} can ask to stop at any time.`,
  ];
  return [
    `The answers on this form are true and complete. I will tell ${pro} before my appointment if anything changes.`,
    `${t.risks} I understand these risks, I agree to follow ${pro}'s aftercare, and I consent to the service. I can ask to stop at any time.`,
  ];
}

const CUSTOM_RISKS = "Beauty services can cause redness, irritation, sensitivity or, rarely, an allergic reaction.";
export function risksFor(key: string) {
  return TEMPLATES[key as TemplateKey]?.risks ?? CUSTOM_RISKS;
}

/** "Brow Wax + Tint" → "brow wax" (menus are replaced on save, so forms are matched by service name). */
export function baseName(name: string) {
  return name.split(" + ")[0].trim().toLowerCase();
}

export type FormRow = typeof consentForms.$inferSelect;
export type ResponseRow = typeof consentResponses.$inferSelect;

export function questionsFor(f: Pick<FormRow, "templateKey" | "extra">): Question[] {
  const t = TEMPLATES[f.templateKey as TemplateKey];
  const base = t ? t.questions : [];
  return [...base, ...f.extra.map((e) => ({ id: `x_${e.id}`, q: e.text, detail: "Tell us more." }))];
}

export async function proForms(proId: string) {
  const rows = await db.select().from(consentForms).where(eq(consentForms.proId, proId));
  return TEMPLATE_KEYS.map((k) => ({ template: TEMPLATES[k], row: rows.find((r) => r.templateKey === k) ?? null }));
}

/** Active forms that cover this booking's service. */
export async function formsForBooking(b: Pick<Booking, "proId" | "serviceName">) {
  const rows = await db.select().from(consentForms).where(and(eq(consentForms.proId, b.proId), eq(consentForms.active, true)));
  const base = baseName(b.serviceName);
  return rows.filter((r) => r.services.some((s) => baseName(s) === base));
}

/** Each form this booking needs, with its response (if any). */
export async function consentStatus(b: Pick<Booking, "id" | "proId" | "serviceName">) {
  const forms = await formsForBooking(b);
  if (!forms.length) return { items: [] as { form: FormRow; response: ResponseRow | null }[], done: true, waitingOnGuardian: false };
  const resp = await db.select().from(consentResponses).where(and(eq(consentResponses.bookingId, b.id), inArray(consentResponses.formId, forms.map((f) => f.id))));
  const items = forms.map((form) => ({ form, response: resp.find((r) => r.formId === form.id) ?? null }));
  return {
    items,
    done: items.every((i) => i.response?.status === "signed"),
    waitingOnGuardian: items.some((i) => i.response?.status === "pending_guardian"),
  };
}

export async function consentDone(b: Pick<Booking, "id" | "proId" | "serviceName">) {
  return (await consentStatus(b)).done;
}

/** Signed responses on a booking (pro + admin view). */
export async function responsesForBooking(bookingId: string) {
  return db.select().from(consentResponses).where(eq(consentResponses.bookingId, bookingId)).orderBy(consentResponses.createdAt);
}

/** The client's last signed answers for this pro + form type — shown pre-filled so returning clients just check them. */
export async function lastAnswers(clientId: string, proId: string, templateKey: string) {
  const [r] = await db.select({ answers: consentResponses.answers }).from(consentResponses)
    .where(and(eq(consentResponses.clientId, clientId), eq(consentResponses.proId, proId), eq(consentResponses.templateKey, templateKey), eq(consentResponses.status, "signed")))
    .orderBy(desc(consentResponses.signedAt)).limit(1);
  return r?.answers ?? null;
}

export function ageOn(dob: string | null | undefined, at = new Date()) {
  if (!dob) return null;
  const d = new Date(`${dob}T12:00:00Z`);
  let a = at.getUTCFullYear() - d.getUTCFullYear();
  const m = at.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < d.getUTCDate())) a--;
  return a;
}

/** Under 18 → a parent or guardian signs (by email). Returns the guardian email on file when there is one. */
export async function minorInfo(clientId: string) {
  const [u, p] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, clientId) }),
    db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, clientId) }),
  ]);
  const age = ageOn(u?.dateOfBirth ?? null);
  return { minor: age != null && age < 18, guardianEmail: p?.guardianEmail ?? null, first: u?.firstName ?? "Your student" };
}

/** Yes answers first: what the pro needs to see before starting. */
export function flagged(r: Pick<ResponseRow, "answers">) {
  return r.answers.filter((a) => a.yes === true);
}

export function cleanAnswers(qs: Question[], form: FormData) {
  const out: ResponseRow["answers"] = [];
  for (const q of qs) {
    const v = String(form.get(`q_${q.id}`) ?? "");
    if (v !== "yes" && v !== "no") return { error: `Answer Yes or No: "${q.q}"` };
    const detail = String(form.get(`d_${q.id}`) ?? "").trim().slice(0, 500);
    if (v === "yes" && q.detail && !detail) return { error: `Tell us a little more for: "${q.q}"` };
    out.push({ id: q.id, q: q.q, yes: v === "yes", detail: v === "yes" ? detail : "" });
  }
  return { answers: out };
}

export function signatureProblem(sig: string, printed: string) {
  if (printed.trim().split(/\s+/).length < 2) return "Type your full legal name.";
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,}$/.test(sig) || sig.length > 200_000) return "Sign in the signature box.";
  return null;
}

export async function bookingForConsent(id: string) {
  return db.query.bookings.findFirst({ where: eq(bookings.id, id) });
}

export async function responseByGuardianToken(token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256").update(token).digest("hex");
  return (await db.select().from(consentResponses).where(eq(consentResponses.guardianTokenHash, h)).limit(1))[0] ?? null;
}

/** The name clients see for the pro (nickname / display name, else first name). */
export async function proShownName(proId: string) {
  const { professionalProfiles } = await import("@/db");
  const [p, u] = await Promise.all([
    db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, proId) }),
    db.query.users.findFirst({ where: eq(users.id, proId) }),
  ]);
  return (p?.displayName || u?.firstName || p?.businessName || "your professional").trim();
}

export const SIGNABLE = ["requested", "pending_payment", "confirmed"];

/** Who may open a signed form: the booking's professional (never their assistant) or a Nearest admin. */
export async function canReadConsent(responseId: string) {
  const { getProViewer } = await import("./build-mode");
  const { getViewer } = await import("./viewer");
  const r = (await db.select().from(consentResponses).where(eq(consentResponses.id, responseId)).limit(1))[0];
  if (!r) return null;
  const v = await getViewer();
  if (v?.admin && v.user) return { r, by: v.user.id, admin: true };
  const pv = await getProViewer();
  if (pv?.user && !pv.assisting && !pv.building && pv.user.id === r.proId) return { r, by: pv.user.id, admin: false };
  return null;
}
