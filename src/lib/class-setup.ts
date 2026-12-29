import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db, categories, cities, classDates } from "@/db";
import { dateCounts, DEFAULT_INCLUDED, STUDENT_INCLUDED, DEFAULT_STUDENT_BRING, DEFAULT_PRO_EXPECT, DEFAULT_AFTER, type Series } from "./class-series";
import { TZ } from "./time";

const hm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

export async function activeCategories() {
  return db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort), asc(categories.name));
}

/** The setup form's starting values (empty for a new class). */
export async function setupInitial(s: Series | null) {
  if (!s) {
    return { title: "", eligibility: "students", proExpect: DEFAULT_PRO_EXPECT, studentTitle: "", studentBring: DEFAULT_STUDENT_BRING, studentIncluded: STUDENT_INCLUDED.join("\n"), description: "", educatorName: "", educatorTitle: "", learn: "", modelGets: "", beforeNote: "", bringNote: "", categoryIds: [], categoryId: null, cityMode: "all" as const, cities: "", citiesState: "TX",
      photos: [], videoUrl: "", sponsored: true, included: DEFAULT_INCLUDED.join("\n"), afterClass: DEFAULT_AFTER, waiverOn: true, showInModelCalls: true, bagItems: [], bagPrice: "", bagCount: "", bagOn: false, dates: [], earlyAccessAt: "", publicAt: "" };
  }
  const ds = await db.select({ d: classDates, city: cities.name, state: cities.state }).from(classDates).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classDates.seriesId, s.id)).orderBy(asc(classDates.startsAt));
  const k = await dateCounts(ds.map((x) => x.d.id));
  const chosen = s.cityIds?.length ? await db.select({ name: cities.name, state: cities.state }).from(cities).where(inArray(cities.id, s.cityIds)) : [];
  const citiesState = chosen[0]?.state ?? "TX";
  // One state goes in the dropdown; cities in another state keep their ", ST" so nothing is lost on save.
  const cityNames = chosen.map((c) => (c.state === citiesState ? c.name : `${c.name}, ${c.state}`)).join("; ");
  return {
    id: s.id, title: s.title, eligibility: s.eligibility ?? "students", proExpect: s.proExpect ?? DEFAULT_PRO_EXPECT, studentTitle: s.studentTitle ?? "", studentBring: s.studentBring ?? DEFAULT_STUDENT_BRING, studentIncluded: (s.studentIncluded ?? STUDENT_INCLUDED).join("\n"), description: s.description ?? "", educatorName: s.educatorName ?? "", educatorTitle: s.educatorTitle ?? "", learn: s.learn ?? "", modelGets: s.modelGets ?? "",
    beforeNote: s.beforeNote ?? "", bringNote: s.bringNote ?? "", categoryIds: s.categoryIds, categoryId: s.categoryId, cityMode: (s.cityIds ? "some" : "all") as "all" | "some", cities: cityNames, citiesState,
    photos: s.photos, videoUrl: s.videoUrl ?? "", sponsored: s.sponsored, included: (s.included.length ? s.included : DEFAULT_INCLUDED).join("\n"), afterClass: s.afterClass ?? DEFAULT_AFTER,
    waiverOn: s.waiverOn, showInModelCalls: s.showInModelCalls, bagItems: s.bagItems, bagPrice: s.bagPriceCents ? (s.bagPriceCents / 100).toFixed(2) : "", bagCount: s.bagCount != null ? String(s.bagCount) : "", bagOn: s.bagOn,
    earlyAccessAt: s.earlyAccessAt ? `${ymd(s.earlyAccessAt)}T${hm(s.earlyAccessAt)}` : "", publicAt: s.publicAt ? `${ymd(s.publicAt)}T${hm(s.publicAt)}` : "",
    dates: ds.filter((x) => x.d.status === "open").map((x) => ({
      id: x.d.id, day: ymd(x.d.startsAt), checkin: x.d.checkinAt ? hm(x.d.checkinAt) : "", start: hm(x.d.startsAt), end: hm(x.d.endsAt), city: x.city ?? "", state: x.state ?? "TX", place: x.d.place ?? "",
      pro: String(x.d.proSeats), stu: String(x.d.studentSeats), taken: `${k[x.d.id].pro} pros · ${k[x.d.id].student} students`, signedUp: k[x.d.id].pro + k[x.d.id].student, locked: x.d.startsAt.getTime() < Date.now(),
    })),
  };
}
