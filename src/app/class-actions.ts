"use server";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { requirePro } from "@/lib/pro";
import { requireBooker } from "@/lib/student";
import { arrivalTimes, classesForPro, getClass, holdModel, holdSeat, MODEL_MIN_AGE, modelAge, payForClass } from "@/lib/live-classes";

/** Model Call Classes — hairdressers reserve seats, models book spots (2026-11-28). Payment goes to Nearest. */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function reserveSeat(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requirePro();
  const c = await getClass(s(form, "classId"));
  if (!c) return { error: "Class not found." };
  if (form.get("agree") !== "on") return { error: "Tick the box to agree first." };
  if (!(await classesForPro(user.id)).some((x) => x.c.id === c.id)) return { error: "This class isn't open to you." };
  const h = await holdSeat(c, user.id);
  if ("error" in h) return { error: h.error };
  const page = `/pro/learn/class/${c.id}`;
  const url = await payForClass("seat", h.id, user.id, user.email, `Seat — ${c.title}`, c.seatPriceCents, page, `${page}?paid=1`);
  redirect(url);
}

export async function bookClassModel(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireBooker();
  const viewer = await getViewer();
  const c = await getClass(s(form, "classId"));
  if (!c) return { error: "This model call isn't available." };
  if (form.get("agree") !== "on") return { error: "Tick the box to agree first." };
  const age = modelAge(user.dateOfBirth);
  if (!viewer?.admin && (age == null || age < MODEL_MIN_AGE)) return { error: `Models must be ${MODEL_MIN_AGE} or older.` };
  const option = s(form, "option") === "hair" ? "hair" : "own";
  const arrive = arrivalTimes(c).find((t) => t.toISOString() === s(form, "arrive"));
  if (!arrive) return { error: "Pick an arrival time." };
  const h = await holdModel(c, user.id, option, arrive);
  if ("error" in h) return { error: h.error };
  const page = `/book/class/${c.id}`;
  const url = await payForClass("model", h.id, user.id, user.email, `${c.modelTitle} — model call`, h.amount, page, `${page}?paid=1`);
  redirect(url);
}
