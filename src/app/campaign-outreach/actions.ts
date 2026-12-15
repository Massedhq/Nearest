"use server";
import { redirect } from "next/navigation";
import { signInWithCode, signOutEmployee, currentEmployee } from "@/lib/co/auth";
import { saveCallReport, type SaveResult } from "@/lib/co/work";

export async function signIn(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const r = await signInWithCode(String(form.get("code") ?? ""));
  if (r.error) return r;
  redirect("/campaign-outreach");
}

export async function signOut() {
  await signOutEmployee();
  redirect("/campaign-outreach");
}

export async function submitReport(_: SaveResult, form: FormData): Promise<SaveResult> {
  const v = await currentEmployee();
  if (!v) return { error: "You were signed out. Sign in again — your report wasn't saved." };
  try { return await saveCallReport(v, form); }
  catch (e) { console.error(e); return { error: "Something went wrong saving the report. Try again." }; }
}
