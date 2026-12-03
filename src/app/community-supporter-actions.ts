"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db, users, communitySupporters } from "@/db";
import { fieldActor, type FieldActor } from "@/lib/team";
import { logActivity } from "@/lib/log";
import { sendEmail } from "@/lib/email";
import { notifyAdmins } from "@/lib/outreach";
import { prefillFrom, SOURCES, type SourceType } from "@/lib/community-supporters";
import { geocode } from "@/lib/geocode";

/**
 * Community business supporters (2026-12-02, owner). Anyone on the field team adds one — only with the business's YES.
 * An owner's add is published right away; an assistant's waits for the owner (bell + email). Owners approve, take off
 * and put back. Everything is logged.
 */
type FormState = { error?: string; ok?: string };
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ID = /^[0-9a-f-]{36}$/;
const APP = () => process.env.APP_URL || "https://usenearest.com";
const refresh = () => { revalidatePath("/outreach", "layout"); revalidatePath("/admin/field", "layout"); revalidatePath("/"); revalidatePath("/supporters"); };
async function actor(): Promise<FieldActor> { const a = await fieldActor(); if (!a) throw new Error("Not allowed."); return a; }
const may = (a: FieldActor, ownerId: string) => a.scope === null || ownerId === a.scope;
const base = (a: FieldActor) => (a.assistant ? "/outreach" : "/admin/field");

export async function addCommunitySupporter(_p: FormState, f: FormData): Promise<FormState> {
  const a = await actor();
  const type = (SOURCES as readonly string[]).includes(s(f, "sourceType")) ? (s(f, "sourceType") as SourceType) : "manual";
  const sourceId = type === "manual" ? null : s(f, "sourceId", 40);
  let ownerId = a.scope ?? a.ownerId;
  if (type !== "manual") {
    const pre = sourceId ? await prefillFrom(a, type, sourceId) : null;
    if (!pre) return { error: "That isn't in your area." };
    ownerId = pre.ownerId;
  }
  const name = s(f, "name", 120), saidYesName = s(f, "saidYesName", 100);
  if (f.get("answer") !== "yes") return { error: "Only list a business when they said yes. If they said no, there's nothing to save — their materials stay either way." };
  if (!name) return { error: "Type the business name to show." };
  if (!saidYesName) return { error: "Who said yes? Type their name." };
  if (f.get("consent") !== "on") return { error: "Tick the box to confirm they said yes to being listed." };
  if (sourceId) {
    const dup = (await db.execute(sql`select status from community_supporters where source_type = ${type} and source_id = ${sourceId} limit 1`)).rows[0] as { status: string } | undefined;
    if (dup) return { error: "This business is already on the Community Supporters list." };
  }
  const owner = !a.assistant;
  const street = s(f, "street", 160) || null, zip = s(f, "zip", 10) || null, city = s(f, "city", 80) || null, st = s(f, "state", 2).toUpperCase() || "TX";
  const pt = await geocode(street, city, st, zip); // map point for Nearest LIVE (city center if the address isn't found)
  const [row] = await db.insert(communitySupporters).values({
    ownerId, name, kind: s(f, "kind", 60) || null, cityName: city, state: st, street, zip, lat: pt?.lat ?? null, lng: pt?.lng ?? null,
    comment: s(f, "comment", 400) || null, saidYesName, saidYesTitle: s(f, "saidYesTitle", 80) || null,
    sourceType: type, sourceId, status: owner ? "published" : "pending", addedBy: a.user.id,
    approvedBy: owner ? a.user.id : null, approvedAt: owner ? new Date() : null,
  }).onConflictDoNothing().returning({ id: communitySupporters.id });
  if (!row) return { error: "This business is already on the Community Supporters list." };
  await logActivity({ actorUserId: a.user.id, action: "field.supporter_added", targetType: "community_supporter", targetId: row.id, after: { name, type, sourceId, status: owner ? "published" : "pending" } });
  if (a.assistant) {
    const title = `New community supporter to approve: ${name}`;
    const body = `${a.user.firstName ?? "Your assistant"} added ${name} to Community Supporters (${saidYesName} said yes). It goes on the website once you approve it.`;
    await notifyAdmins({ kind: "field", title, body, href: "/admin/field/supporters" }, [ownerId]).catch(() => undefined);
    const o = await db.query.users.findFirst({ where: eq(users.id, ownerId), columns: { email: true } });
    await sendEmail({ to: o?.email, subject: title, eyebrow: "Field team", heading: title, lines: [body], button: { label: "Review it", url: `${APP()}/admin/field/supporters` } }).catch(() => undefined);
  }
  refresh();
  redirect(`${base(a)}/supporters?added=${encodeURIComponent(owner ? `${name} is on the website now. Add their logo below if you have it.` : `${name} was sent for approval. Add their logo below if you have it.`)}#s-${row.id}`);
}

async function mine(a: FieldActor, id: string) {
  if (!ID.test(id)) return null;
  const r = await db.query.communitySupporters.findFirst({ where: eq(communitySupporters.id, id) });
  return r && may(a, r.ownerId) ? r : null;
}

/** Owners: approve, take off (business asked / mistake), put back. */
export async function setSupporterStatus(f: FormData) {
  const a = await actor();
  if (a.assistant) throw new Error("Only owners can do that.");
  const r = await mine(a, s(f, "id", 40));
  const to = s(f, "to", 20);
  if (!r || !["published", "removed"].includes(to)) return;
  await db.update(communitySupporters).set(to === "published"
    ? { status: "published", approvedBy: r.approvedBy ?? a.user.id, approvedAt: r.approvedAt ?? new Date(), removedAt: null, removedReason: null }
    : { status: "removed", removedAt: new Date(), removedReason: s(f, "reason", 200) || null }).where(eq(communitySupporters.id, r.id));
  await logActivity({ actorUserId: a.user.id, action: to === "published" ? "field.supporter_published" : "field.supporter_removed", targetType: "community_supporter", targetId: r.id, before: { status: r.status }, after: { status: to } });
  refresh();
}

/** Owners edit what shows; assistants can fix their own pending ones. */
export async function editSupporter(_p: FormState, f: FormData): Promise<FormState> {
  const a = await actor();
  const r = await mine(a, s(f, "id", 40));
  if (!r || (a.assistant && (r.status !== "pending" || r.addedBy !== a.user.id))) return { error: "Not allowed." };
  const name = s(f, "name", 120);
  if (!name) return { error: "Type the business name." };
  const base = { name, kind: s(f, "kind", 60) || null, cityName: s(f, "city", 80) || null, state: s(f, "state", 2).toUpperCase() || null, street: s(f, "street", 160) || null, zip: s(f, "zip", 10) || null, comment: s(f, "comment", 400) || null };
  const moved = base.street !== r.street || base.cityName !== r.cityName || base.zip !== r.zip;
  const pt = moved ? await geocode(base.street, base.cityName, base.state ?? "TX", base.zip) : null;
  const next = moved ? { ...base, lat: pt?.lat ?? null, lng: pt?.lng ?? null } : base;
  await db.update(communitySupporters).set(next).where(eq(communitySupporters.id, r.id));
  await logActivity({ actorUserId: a.user.id, action: "field.supporter_edited", targetType: "community_supporter", targetId: r.id, before: { name: r.name, kind: r.kind, cityName: r.cityName, comment: r.comment }, after: next });
  refresh();
  return { ok: "Saved." };
}

/** Logo (optional) — uploaded to field/<me>/supporter/; "remove" clears it. */
export async function saveSupporterLogo(id: string, urls: string[]): Promise<{ error?: string }> {
  const a = await actor();
  const r = await mine(a, id);
  if (!r || (a.assistant && r.addedBy !== a.user.id)) return { error: "Not allowed." };
  const url = urls.find((u) => u.includes(`.public.blob.vercel-storage.com/field/${a.user.id}/supporter/`));
  if (!url) return { error: "Upload an image." };
  await db.update(communitySupporters).set({ logoUrl: url }).where(eq(communitySupporters.id, r.id));
  await logActivity({ actorUserId: a.user.id, action: "field.supporter_logo", targetType: "community_supporter", targetId: r.id, after: { url } });
  refresh();
  return {};
}

export async function removeSupporterLogo(f: FormData) {
  const a = await actor();
  const r = await mine(a, s(f, "id", 40));
  if (!r || (a.assistant && r.addedBy !== a.user.id)) return;
  await db.update(communitySupporters).set({ logoUrl: null }).where(eq(communitySupporters.id, r.id));
  await logActivity({ actorUserId: a.user.id, action: "field.supporter_logo", targetType: "community_supporter", targetId: r.id, before: { url: r.logoUrl }, after: { url: null } });
  refresh();
}
