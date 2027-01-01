import "server-only";
import { eq } from "drizzle-orm";
import { db, platformSettings } from "@/db";

/** Home page supporters rows (educators + community businesses) on/off (2026-12-31, owner). Missing = OFF. */
export const HOME_SUPPORTERS_KEY = "home.show_supporters";

export async function homeSupportersOn() {
  try {
    const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, HOME_SUPPORTERS_KEY) });
    return r?.value === true;
  } catch { return false; }
}

export async function setHomeSupporters(on: boolean, userId: string) {
  await db.insert(platformSettings).values({ key: HOME_SUPPORTERS_KEY, value: on, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: on, updatedBy: userId, updatedAt: new Date() } });
}

/**
 * Home page design switch (owner): "photo" (DEFAULT — dark, six-person photo, wide doors), "campus" (cream, four students outdoors),
 * "studio" (dark, six-person group, square door tiles, service photos, bottom bar) or "classic" (the original). 2027-01-01: campus + studio added.
 */
export const HOME_DESIGN_KEY = "home.design";
export const HOME_DESIGNS = ["photo", "campus", "studio", "classic"] as const;
export type HomeDesign = (typeof HOME_DESIGNS)[number];
export const HOME_DESIGN_LABEL: Record<HomeDesign, string> = { photo: "Photo (six students, wide doors)", campus: "Campus (cream, four students)", studio: "Studio (group photo, tiles, service photos)", classic: "Original" };
export const isHomeDesign = (v: unknown): v is HomeDesign => HOME_DESIGNS.includes(v as HomeDesign);

export async function homeDesign(): Promise<HomeDesign> {
  try {
    const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, HOME_DESIGN_KEY) });
    return isHomeDesign(r?.value) ? r.value : "photo";
  } catch { return "photo"; }
}

export async function setHomeDesign(d: HomeDesign, userId: string) {
  await db.insert(platformSettings).values({ key: HOME_DESIGN_KEY, value: d, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: d, updatedBy: userId, updatedAt: new Date() } });
}
