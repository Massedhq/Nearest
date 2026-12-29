"use server";
import { headers } from "next/headers";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, demoRequests } from "@/db";
import { demoById } from "@/lib/demo";
import { getViewer } from "@/lib/viewer";
import { notifyAdmins } from "@/lib/outreach";

/* "Request This Service" on a sample profile (2026-12-29). Saves genuine interest — never a booking, payment or
   notification to a professional. The owners get one quiet bell per request. */

type State = { error?: string; ok?: boolean };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function requestDemoService(_: State, form: FormData): Promise<State> {
  if (String(form.get("website") ?? "")) return { ok: true }; // honeypot
  const d = await demoById(String(form.get("demoId") ?? ""));
  if (!d || !d.d.active) return { error: "This sample profile isn't available anymore." };
  const service = String(form.get("service") ?? "").trim();
  if (!(d.d.services ?? []).some((s) => s.name === service)) return { error: "Pick a service." };
  const viewer = await getViewer();
  const u = viewer?.user ?? null;
  const name = (u ? [u.firstName, u.lastName].filter(Boolean).join(" ") : String(form.get("name") ?? "")).trim().slice(0, 80);
  const email = (u?.email ?? String(form.get("email") ?? "")).trim().toLowerCase().slice(0, 160);
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  if (!u) {
    if (name.length < 2) return { error: "Add your name." };
    if (!EMAIL.test(email)) return { error: "Add an email we can reach you at." };
    if (form.get("consent") !== "on") return { error: "Tick the box so we can email you about this service." };
  }
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  if (ip) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(demoRequests).where(and(eq(demoRequests.ip, ip), gt(demoRequests.createdAt, sql`now() - interval '1 hour'`)));
    if (n >= 5) return { error: "You've sent a few requests already — try again in a little while." };
  }
  const [dup] = await db.select({ id: demoRequests.id }).from(demoRequests)
    .where(and(eq(demoRequests.email, email), eq(demoRequests.serviceName, service), eq(demoRequests.demoId, d.d.id))).limit(1);
  if (dup) return { ok: true };
  await db.insert(demoRequests).values({ demoId: d.d.id, demoName: d.d.businessName || d.d.displayName, categoryName: d.category, cityName: d.city, serviceName: service, userId: u?.id ?? null, name: name || email, email, note, ip });
  await notifyAdmins({ kind: "demo_request", title: `Service request: ${service}`, body: `${name || email} · ${d.city ?? ""} · from the sample profile ${d.d.businessName || d.d.displayName}`, href: "/admin/demo/requests" }).catch(() => {});
  return { ok: true };
}
