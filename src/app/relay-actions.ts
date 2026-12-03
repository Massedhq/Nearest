"use server";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/viewer";
import { linkByCode, releaseCard, startPass, type Audience } from "@/lib/relay";

/** Gold (students) / Platinum (pros) relay — the person's own account. The audience comes from the account type. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 80) => String(f.get(k) ?? "").trim().slice(0, max);
const refresh = () => { revalidatePath("/cards"); revalidatePath("/account"); revalidatePath("/pro/home"); revalidatePath("/live"); };

async function who(): Promise<{ id: string; a: Audience } | null> {
  const v = await getViewer();
  const t = v?.user?.accountType;
  if (!v?.user || (t !== "student" && t !== "professional")) return null;
  return { id: v.user.id, a: t === "student" ? "student" : "pro" };
}

/** The store employee (or owner) picks the pickup on this phone and types its secret number. */
export async function releaseRelayCard(_: FormState, f: FormData): Promise<FormState> {
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await releaseCard(w.id, w.a, s(f, "pickup", 40), s(f, "pin", 8));
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}

/** "Pass the card" — makes (or shows again) the 6-digit pass code. */
export async function passRelayCard(_: FormState, _f: FormData): Promise<FormState> {
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await startPass(w.id, w.a);
  refresh();
  return "code" in r ? { ok: `Your pass code is ${r.code}. Give it to the next person with the card.` } : { error: r.error };
}

/** The next person types the pass code from whoever handed them the card. */
export async function linkRelayCard(_: FormState, f: FormData): Promise<FormState> {
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await linkByCode(w.id, w.a, s(f, "code", 12));
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}
