"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, trendingStyles, platformSettings } from "@/db";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { styleProblem, STRIP_KEY } from "@/lib/trending";
import { chicagoToUtc } from "@/lib/time";

/* Admin → Trending Styles (main owner only, every action logged trending.*). */

type State = { error?: string };
const UUID = /^[0-9a-f-]{36}$/;
const str = (f: FormData, k: string, max = 300) => String(f.get(k) ?? "").trim().slice(0, max);
const back = (msg: string): never => redirect(`/admin/trending?msg=${encodeURIComponent(msg)}`);
const refresh = () => { revalidatePath("/admin/trending"); revalidatePath("/home"); revalidatePath("/browse"); };
const untilFrom = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? chicagoToUtc(v, "23:59") : null);

export async function saveTrendingStyle(_: State, form: FormData): Promise<State> {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  const title = str(form, "title", 80);
  const photoUrl = str(form, "photoUrl", 600);
  const source = str(form, "source", 20);
  const postUrl = str(form, "postUrl", 600) || null;
  const cat = Number(str(form, "categoryId", 10));
  const categoryId = Number.isInteger(cat) && cat > 0 ? cat : null;
  const showUntil = untilFrom(str(form, "showUntil", 10));
  const permission = form.get("permission") === "on";
  const problem = styleProblem({ title, photoUrl, source, permission, postUrl });
  if (problem) return { error: problem };
  if (showUntil && showUntil.getTime() < Date.now()) return { error: "Pick a Show until day that hasn't passed yet, or leave it empty." };
  const values = { title, photoUrl, source, postUrl, categoryId, showUntil, permissionAt: new Date(), updatedAt: new Date() };
  if (UUID.test(id)) {
    const before = await db.query.trendingStyles.findFirst({ where: eq(trendingStyles.id, id) });
    if (!before) return { error: "That style is gone." };
    await db.update(trendingStyles).set(values).where(eq(trendingStyles.id, id));
    await logActivity({ actorUserId: user.id, action: "trending.edited", targetType: "trending_style", targetId: id, before: { title: before.title, source: before.source, showUntil: before.showUntil }, after: { title, source, showUntil } });
    refresh();
    return back(`${title} saved.`);
  }
  const [row] = await db.insert(trendingStyles).values({ ...values, addedBy: user.id }).returning({ id: trendingStyles.id });
  await logActivity({ actorUserId: user.id, action: "trending.added", targetType: "trending_style", targetId: row.id, after: { title, source, categoryId, showUntil } });
  refresh();
  return back(`${title} is in the Trending now strip.`);
}

export async function setTrendingActive(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  if (!UUID.test(id)) back("Something went wrong.");
  const on = form.get("on") === "1";
  const [r] = await db.update(trendingStyles).set({ active: on, updatedAt: new Date() }).where(eq(trendingStyles.id, id)).returning({ title: trendingStyles.title });
  await logActivity({ actorUserId: user.id, action: on ? "trending.put_back" : "trending.taken_down", targetType: "trending_style", targetId: id, after: on });
  refresh();
  back(r ? (on ? `${r.title} is showing again.` : `${r.title} was taken down.`) : "That style is gone.");
}

export async function deleteTrendingStyle(form: FormData) {
  const { user } = await requireMainOwner();
  const id = str(form, "id", 40);
  if (!UUID.test(id)) back("Something went wrong.");
  const [r] = await db.delete(trendingStyles).where(eq(trendingStyles.id, id)).returning();
  if (r) await logActivity({ actorUserId: user.id, action: "trending.deleted", targetType: "trending_style", targetId: id, before: { title: r.title, source: r.source, photoUrl: r.photoUrl, postUrl: r.postUrl } });
  refresh();
  back(r ? `${r.title} was deleted.` : "That style is gone.");
}

/** Show or hide the whole Trending now strip everywhere. */
export async function setStripOn(form: FormData) {
  const { user } = await requireMainOwner();
  const on = form.get("on") === "1";
  await db.insert(platformSettings).values({ key: STRIP_KEY, value: on, updatedBy: user.id }).onConflictDoUpdate({ target: platformSettings.key, set: { value: on, updatedBy: user.id, updatedAt: new Date() } });
  await logActivity({ actorUserId: user.id, action: "trending.strip_shown", targetType: "setting", targetId: STRIP_KEY, after: on });
  refresh();
  back(on ? "The Trending now strip is showing." : "The Trending now strip is hidden everywhere.");
}
