"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { db, demoProfiles, demoRequests } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { cleanServices, cleanList, blobUrl, DEMO_LIMITS } from "@/lib/demo";

/* Admin → Marketplace Demo Profiles (2026-12-29). Every write is logged demo.*. Changes show on the site right away. */

type State = { error?: string };
const UUID = /^[0-9a-f-]{36}$/;
const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const refresh = () => { revalidatePath("/admin/demo"); revalidatePath("/home"); revalidatePath("/browse"); };
const go = (path: string, msg: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`);

export async function saveDemo(_: State, form: FormData): Promise<State> {
  const { user } = await requireAdmin();
  const id = s(form, "id", 40);
  const displayName = s(form, "displayName", 80);
  const businessName = s(form, "businessName", 80) || null;
  if (displayName.length < 2) return { error: "Add the professional's name." };
  const cityId = Number(s(form, "cityId", 10)) || null;
  const categoryId = Number(s(form, "categoryId", 10)) || null;
  if (!cityId) return { error: "Pick a city." };
  if (!categoryId) return { error: "Pick a service category." };
  const bio = s(form, "bio", DEMO_LIMITS.bioMax);
  const specialties = cleanList(s(form, "specialties", 400), DEMO_LIMITS.specialties);
  let rawServices: unknown = [];
  try { rawServices = JSON.parse(String(form.get("services") ?? "[]")); } catch { return { error: "Services didn't save — try again." }; }
  const svc = cleanServices(rawServices);
  if ("error" in svc) return { error: svc.error };
  const photoUrl = s(form, "photoUrl", 600) || null;
  if (photoUrl && !blobUrl(photoUrl)) return { error: "The photo didn't upload — try again." };
  let portfolio: string[] = [];
  try { portfolio = (JSON.parse(String(form.get("portfolio") ?? "[]")) as unknown[]).map(String).filter(blobUrl).slice(0, DEMO_LIMITS.portfolio); } catch { return { error: "Portfolio photos didn't save — try again." }; }
  const active = form.get("active") === "on";
  const values = { displayName, businessName, cityId, categoryId, bio, specialties, services: svc.services, photoUrl, portfolio, active, updatedAt: new Date() };

  if (UUID.test(id)) {
    const before = await db.query.demoProfiles.findFirst({ where: eq(demoProfiles.id, id) });
    if (!before) return { error: "That profile was deleted." };
    await db.update(demoProfiles).set(values).where(eq(demoProfiles.id, id));
    await logActivity({ actorUserId: user.id, action: "demo.edited", targetType: "demo_profile", targetId: id, before: { name: before.displayName, active: before.active, cityId: before.cityId, categoryId: before.categoryId }, after: { name: displayName, active, cityId, categoryId } });
    refresh();
    return go(`/admin/demo/${id}`, "Saved — the site is updated.");
  }
  const [row] = await db.insert(demoProfiles).values(values).returning({ id: demoProfiles.id });
  await logActivity({ actorUserId: user.id, action: "demo.created", targetType: "demo_profile", targetId: row.id, after: { name: displayName, active, cityId, categoryId } });
  refresh();
  return go(`/admin/demo/${row.id}`, "Profile created.");
}

export async function setDemoActive(form: FormData) {
  const { user } = await requireAdmin();
  const id = s(form, "id", 40);
  if (!UUID.test(id)) go("/admin/demo", "Something went wrong.");
  // From the profile page ("on") or a row button inside the list's bulk form ("on_<id>").
  const on = String(form.get("on") ?? form.get(`on_${id}`) ?? "") === "1";
  await db.update(demoProfiles).set({ active: on, updatedAt: new Date() }).where(eq(demoProfiles.id, id));
  await logActivity({ actorUserId: user.id, action: on ? "demo.activated" : "demo.deactivated", targetType: "demo_profile", targetId: id });
  refresh();
  go(s(form, "back", 80) || `/admin/demo/${id}`, on ? "Profile is active — it shows on the site." : "Profile is inactive — hidden from the site.");
}

export async function deleteDemo(form: FormData) {
  const { user } = await requireAdmin();
  const id = s(form, "id", 40);
  if (!UUID.test(id)) go("/admin/demo", "Something went wrong.");
  const [r] = await db.delete(demoProfiles).where(eq(demoProfiles.id, id)).returning();
  if (r) await logActivity({ actorUserId: user.id, action: "demo.deleted", targetType: "demo_profile", targetId: id, before: { name: r.displayName, business: r.businessName, cityId: r.cityId, categoryId: r.categoryId } });
  refresh();
  go("/admin/demo", r ? `${r.displayName} was deleted.` : "That profile was already gone.");
}

/** Selected rows: activate / deactivate / delete. */
export async function bulkDemo(form: FormData) {
  const { user } = await requireAdmin();
  const ids = form.getAll("ids").map(String).filter((x) => UUID.test(x)).slice(0, 500);
  const op = s(form, "op", 20);
  const back = s(form, "back", 300) || "/admin/demo";
  if (!ids.length) go(back, "Tick at least one profile first.");
  if (op === "activate" || op === "deactivate") {
    await db.update(demoProfiles).set({ active: op === "activate", updatedAt: new Date() }).where(inArray(demoProfiles.id, ids));
  } else if (op === "delete") {
    if (form.get("sure") !== "yes") go(back, "Deleting needs the confirm box ticked.");
    await db.delete(demoProfiles).where(inArray(demoProfiles.id, ids));
  } else go(back, "Pick what to do with the selected profiles.");
  await logActivity({ actorUserId: user.id, action: `demo.bulk_${op}`, targetType: "demo_profile", targetId: `${ids.length}`, after: { ids } });
  refresh();
  go(back, `${ids.length} profile${ids.length === 1 ? "" : "s"} ${op === "activate" ? "activated" : op === "deactivate" ? "deactivated" : "deleted"}.`);
}

/** Every demo profile at once. */
export async function setAllDemos(form: FormData) {
  const { user } = await requireAdmin();
  const on = form.get("on") === "1";
  const rows = await db.update(demoProfiles).set({ active: on, updatedAt: new Date() }).returning({ id: demoProfiles.id });
  await logActivity({ actorUserId: user.id, action: on ? "demo.all_activated" : "demo.all_deactivated", targetType: "demo_profile", targetId: "all", after: { count: rows.length } });
  refresh();
  go("/admin/demo", on ? `All ${rows.length} demo profiles are active.` : `All ${rows.length} demo profiles are hidden from the site.`);
}

export async function setDemoRequestStatus(form: FormData) {
  const { user } = await requireAdmin();
  const id = s(form, "id", 40);
  const status = s(form, "status", 20);
  if (!UUID.test(id) || !["new", "contacted", "closed"].includes(status)) go("/admin/demo/requests", "Something went wrong.");
  await db.update(demoRequests).set({ status }).where(eq(demoRequests.id, id));
  await logActivity({ actorUserId: user.id, action: "demo.request_status", targetType: "demo_request", targetId: id, after: status });
  revalidatePath("/admin/demo/requests");
  go(s(form, "back", 200) || "/admin/demo/requests", "Updated.");
}
