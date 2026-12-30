"use server";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/viewer";
import { relayOn, RELAY_PAUSED } from "@/lib/relay-switch";
import { activateCard, answerHandoff, linkByCode, linkByScan, releaseCard, startPass, type Audience, type Spot } from "@/lib/relay";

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

/** Older flow (store employee + secret number). Not shown since 2026-12-22 — kept for any screen still open. */
export async function releaseRelayCard(_: FormState, f: FormData): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await releaseCard(w.id, w.a, s(f, "pickup", 40), s(f, "pin", 8));
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}

/** "Activate my card" (2026-12-22) — no store employee. The location is only needed when the card wasn't waiting at a store. */
export async function activateRelayCard(spot: Spot | null): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await activateCard(w.id, w.a, spot);
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}

/** "Pass the card" — opens the handoff and shows the backup 6-digit code. */
export async function passRelayCard(_: FormState, _f: FormData): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await startPass(w.id, w.a);
  refresh();
  return "code" in r ? { ok: "Ready to pass. Have the next person scan the card." } : { error: r.error };
}

/** The next person, after scanning the card: their location → the holder is asked to approve. */
export async function claimRelayHere(spot: Spot): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await linkByScan(w.id, w.a, spot);
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}

/** Backup: the next person types the holder's 6-digit code (with their location). */
export async function linkRelayCode(code: string, spot: Spot): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await linkByCode(w.id, w.a, String(code).slice(0, 12), spot);
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}

/** The holder: "Yes, approve" / "That's not them". */
export async function answerRelay(_: FormState, f: FormData): Promise<FormState> {
  if (!(await relayOn())) return { error: RELAY_PAUSED };
  const w = await who();
  if (!w) return { error: "Sign in first." };
  const r = await answerHandoff(w.id, s(f, "hold", 40), s(f, "yes", 3) === "1");
  refresh();
  return "ok" in r ? { ok: r.ok } : { error: r.error };
}
