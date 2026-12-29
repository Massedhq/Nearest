"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/viewer";
import { CLASSROOM_COOKIE, enroll, enrollmentFor, isKind, rememberClassroom, sendGuardianLink, signAsGuardian, type EnrollInput } from "@/lib/classroom";

/* Nearest Classroom (2026-12-28): enrolling once as a professional (free hands-on training) or a model. */

type State = { error?: string; ok?: boolean };

/** Signed out: remember what they were enrolling in, then the normal sign-up (matching their door) or sign-in. */
export async function startClassroom(form: FormData) {
  const kind = String(form.get("kind"));
  const who = String(form.get("who"));
  const go = String(form.get("go"));
  if (!isKind(kind)) redirect("/");
  await rememberClassroom(kind);
  if (go === "signin") redirect(`/sign-in?redirect_url=${encodeURIComponent(`/classroom/${kind}`)}`);
  if (kind === "pro") redirect("/pro/sign-up");
  if (who === "public") redirect(`/join?next=${encodeURIComponent("/classroom/model")}`);
  redirect("/sign-up");
}

const list = (f: FormData, k: string) => f.getAll(k).map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

export async function submitEnrollment(_: State, form: FormData): Promise<State> {
  const viewer = await getViewer();
  if (!viewer?.user) return { error: "Sign in first." };
  const kind = str(form, "kind", 10);
  if (!isKind(kind)) return { error: "Something went wrong. Start again." };
  const h = await headers();
  const input: EnrollInput = {
    kind, zip: str(form, "zip", 10), styles: list(form, "styles"), length: str(form, "length", 30), experience: str(form, "experience", 30), days: list(form, "days"), travel: str(form, "travel", 30), shirt: str(form, "shirt", 5),
    allergies: str(form, "allergies", 1000), ackTerms: form.get("ack1") === "on", ackRisk: form.get("ack2") === "on", ackNoGuarantee: form.get("ack3") === "on", mediaOk: form.get("media") === "on",
    printedName: str(form, "printedName", 120), signature: String(form.get("signature") ?? ""), termsVersion: str(form, "termsVersion", 40),
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null, userAgent: h.get("user-agent"),
  };
  const r = await enroll(viewer.user.id, input);
  if ("error" in r) return { error: r.error };
  (await cookies()).delete(CLASSROOM_COOKIE);
  revalidatePath("/account"); revalidatePath("/pro/home");
  redirect(`/classroom/${kind}/done`);
}

export async function resendClassroomGuardian() {
  const viewer = await getViewer();
  if (!viewer?.user) redirect("/sign-in");
  const e = await enrollmentFor(viewer.user.id, "model");
  if (e && e.status === "pending_guardian" && (!e.guardianSentAt || Date.now() - e.guardianSentAt.getTime() > 2 * 60_000)) await sendGuardianLink(e.id);
  redirect("/classroom/model/done?sent=1");
}

export async function guardianSignClassroom(_: State, form: FormData): Promise<State> {
  const h = await headers();
  const r = await signAsGuardian(str(form, "token", 60), {
    name: str(form, "name", 120), relationship: str(form, "relationship", 60), phone: str(form, "phone", 30), email: str(form, "email", 160), printed: str(form, "printedName", 120),
    signature: String(form.get("signature") ?? ""), acks: form.get("ack1") === "on" && form.get("ack2") === "on" && form.get("ack3") === "on", media: form.get("media") === "on",
    termsVersion: str(form, "termsVersion", 40), ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
  });
  if ("error" in r) return { error: r.error };
  return { ok: true };
}
