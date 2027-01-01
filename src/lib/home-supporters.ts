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

/** Home page design switch (2026-12-31, owner): "photo" (her uploaded design, DEFAULT since 2026-12-31 night) or "classic" (the original). */
export const HOME_DESIGN_KEY = "home.design";
export type HomeDesign = "classic" | "photo";

export async function homeDesign(): Promise<HomeDesign> {
  try {
    const r = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, HOME_DESIGN_KEY) });
    return r?.value === "classic" ? "classic" : "photo";
  } catch { return "photo"; }
}

export async function setHomeDesign(d: HomeDesign, userId: string) {
  await db.insert(platformSettings).values({ key: HOME_DESIGN_KEY, value: d, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: d, updatedBy: userId, updatedAt: new Date() } });
}
