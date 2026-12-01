import "server-only";
import { sql } from "drizzle-orm";
import { db, platformSettings } from "@/db";
import { addDays, centralToday } from "./field-tasks";

/**
 * The owner's calendar (2026-11-30, owner). Everything that needs the owner in person — meetings and card drop-offs
 * booked at organizations (field_steps), team meetings, marketing drop-offs (except "They put it up") and pop-ups —
 * plus her working hours. Her assistants see it too (where she's booked, where she's open, where she's off).
 * Rules: never Saturdays or Sundays; Mondays not before 10 AM. Hours per weekday are in platform_settings
 * "field.owner_hours.<ownerId>" (Field team → My calendar). Assistants can only book her inside her open time.
 */
export type DayHours = { start: string; end: string };
export type Hours = Record<number, DayHours | null>; // 0 = Sunday … 6 = Saturday
export const DEFAULT_HOURS: Hours = { 0: null, 1: { start: "10:00", end: "17:00" }, 2: { start: "09:00", end: "17:00" }, 3: { start: "09:00", end: "17:00" }, 4: { start: "09:00", end: "17:00" }, 5: { start: "09:00", end: "17:00" }, 6: null };
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Minutes kept clear around a booking for travel. */
export const TRAVEL_MIN = 30;
const KEY = (ownerId: string) => `field.owner_hours.${ownerId}`;
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export const hmLabel = (hm: string) => { const h = Number(hm.slice(0, 2)); return `${h % 12 || 12}${hm.slice(3) === "00" ? "" : `:${hm.slice(3)}`} ${h < 12 ? "AM" : "PM"}`; };

/** Her hours, with the fixed rules applied: weekends off, Monday never before 10 AM. */
export function cleanHours(raw: unknown): Hours {
  const out: Hours = { ...DEFAULT_HOURS };
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const d of [1, 2, 3, 4, 5]) {
    const v = r[String(d)] as { start?: string; end?: string } | null | undefined;
    if (v === null) { out[d] = null; continue; }
    if (!v || !HM.test(v.start ?? "") || !HM.test(v.end ?? "")) continue;
    let start = v.start!;
    if (d === 1 && toMin(start) < 600) start = "10:00";
    out[d] = toMin(v.end!) > toMin(start) ? { start, end: v.end! } : DEFAULT_HOURS[d];
  }
  out[0] = null; out[6] = null;
  return out;
}

export async function ownerHours(ownerId: string): Promise<Hours> {
  const row = (await db.execute(sql`select value from platform_settings where key = ${KEY(ownerId)} limit 1`)).rows[0] as { value: unknown } | undefined;
  return cleanHours(row?.value);
}

export async function saveOwnerHours(ownerId: string, hours: Hours) {
  const value = cleanHours(hours);
  await db.insert(platformSettings).values({ key: KEY(ownerId), value: value as never }).onConflictDoUpdate({ target: platformSettings.key, set: { value: value as never } });
  return value;
}

/** Central date + minutes since midnight for an instant. */
export function central(at: Date) {
  const ymd = at.toLocaleDateString("sv-SE", { timeZone: "America/Chicago" });
  const [h, m] = at.toLocaleTimeString("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number);
  return { ymd, min: (h % 24) * 60 + m, dow: new Date(`${ymd}T12:00:00Z`).getUTCDay() };
}

export type CalItem = { id: string; kind: "meeting" | "virtual" | "dropoff" | "team" | "marketing" | "popup"; title: string; where: string | null; day: string; start: number | null; end: number | null; href: string | null };
const KIND_LABEL: Record<CalItem["kind"], string> = { meeting: "Meeting", virtual: "Virtual meeting", dropoff: "Card drop-off", team: "Team meeting", marketing: "Marketing drop-off", popup: "Pop-up" };
export const calKind = (k: CalItem["kind"]) => KIND_LABEL[k];

/** Everything on her calendar between two Central days (inclusive). */
export async function calendarItems(ownerId: string, from: string, to: string): Promise<CalItem[]> {
  const lo = `${from} 00:00`, hi = `${addDays(to, 1)} 00:00`;
  const steps = (await db.execute(sql`select s.id, s.kind, s.starts_at, p.name, p.id as place_id, concat_ws(', ', p.street, c.name) as where
    from field_steps s join card_places p on p.id = s.place_id left join cities c on c.id = p.city_id
    where s.owner_id = ${ownerId} and s.status = 'planned'
      and s.starts_at >= (${lo}::timestamp at time zone 'America/Chicago') and s.starts_at < (${hi}::timestamp at time zone 'America/Chicago')`)).rows as { id: string; kind: string; starts_at: string; name: string; place_id: string; where: string | null }[];
  const meets = (await db.execute(sql`select id, title, starts_at, minutes, place, how from team_meetings
    where owner_id = ${ownerId} and status = 'planned'
      and starts_at >= (${lo}::timestamp at time zone 'America/Chicago') and starts_at < (${hi}::timestamp at time zone 'America/Chicago')`)).rows as { id: string; title: string; starts_at: string; minutes: number; place: string | null; how: string }[];
  const drops = (await db.execute(sql`select d.id, d.name, d.deliver_on, concat_ws(', ', d.street, c.name) as where from marketing_dropoffs d left join cities c on c.id = d.city_id
    where d.owner_id = ${ownerId} and d.status = 'approved' and d.delivered_at is null and d.delivery <> 'they' and d.deliver_on between ${from} and ${to}`)).rows as { id: string; name: string; deliver_on: string; where: string | null }[];
  const pops = (await db.execute(sql`select id, name, starts_at, ends_at, concat_ws(', ', street, city_name) as where from field_popups
    where owner_id = ${ownerId} and status in ('planned','confirmed')
      and starts_at < (${hi}::timestamp at time zone 'America/Chicago') and ends_at >= (${lo}::timestamp at time zone 'America/Chicago')`)).rows as { id: string; name: string; starts_at: string; ends_at: string; where: string | null }[];
  const out: CalItem[] = [];
  for (const s of steps) { const c = central(new Date(s.starts_at)); out.push({ id: s.id, kind: s.kind === "virtual" ? "virtual" : s.kind === "dropoff" ? "dropoff" : "meeting", title: s.name, where: s.where, day: c.ymd, start: c.min, end: c.min + 60, href: `/org/${s.place_id}` }); }
  for (const m of meets) { const c = central(new Date(m.starts_at)); out.push({ id: m.id, kind: "team", title: m.title, where: m.how === "in_person" ? m.place : m.how === "phone" ? "Phone" : "Video", day: c.ymd, start: c.min, end: c.min + (m.minutes || 30), href: "/meetings" }); }
  for (const d of drops) out.push({ id: d.id, kind: "marketing", title: d.name, where: d.where, day: d.deliver_on, start: null, end: null, href: "/dropoffs" });
  for (const p of pops) {
    const s = central(new Date(p.starts_at)), e = central(new Date(p.ends_at));
    out.push({ id: p.id, kind: "popup", title: p.name, where: p.where, day: s.ymd, start: s.min, end: e.ymd === s.ymd ? e.min : 24 * 60, href: `/popups#p-${p.id}` });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? -1) - (b.start ?? -1));
}

/** Open windows in a day: her hours minus timed bookings (with travel time around each). */
export function openWindows(hours: DayHours | null, items: CalItem[]) {
  if (!hours) return [];
  let free: [number, number][] = [[toMin(hours.start), toMin(hours.end)]];
  for (const it of items) {
    if (it.start == null) continue;
    const a = it.start - TRAVEL_MIN, b = (it.end ?? it.start + 60) + TRAVEL_MIN;
    free = free.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, b), y]]).filter(([p, q]) => q - p >= 30) as [number, number][]);
  }
  return free;
}
export const minLabel = (m: number) => hmLabel(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);

/**
 * Can she be booked at this time for this long? Returns the reason when she can't (weekend, Monday before 10, outside her
 * hours, or another booking within travel time), else null.
 */
export async function bookingProblem(ownerId: string, at: Date, minutes = 60, name = "She") {
  const c = central(at);
  const hours = (await ownerHours(ownerId))[c.dow];
  if (c.dow === 0 || c.dow === 6) return `${name} doesn't work on Saturdays or Sundays. Pick a weekday.`;
  if (!hours) return `${name} isn't working that day. Pick another day.`;
  if (c.min < toMin(hours.start) || c.min + minutes > toMin(hours.end))
    return `${name} works ${hmLabel(hours.start)}–${hmLabel(hours.end)} on ${WEEKDAYS[c.dow]}s${c.dow === 1 ? " (never before 10 AM on Mondays)" : ""}. Pick a time in those hours.`;
  const items = await calendarItems(ownerId, c.ymd, c.ymd);
  const clash = items.find((it) => it.start != null && c.min < (it.end ?? it.start + 60) + TRAVEL_MIN && c.min + minutes > it.start - TRAVEL_MIN);
  if (clash) return `${name} is booked then (${calKind(clash.kind)}: ${clash.title} at ${minLabel(clash.start!)}). Check ${name}'s calendar and pick an open time.`;
  return null;
}

/** A day-only booking (a marketing drop-off with a day): just the weekend rule. */
export function dayProblem(ymd: string, name = "She") {
  const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6 ? `${name} doesn't work on Saturdays or Sundays. Pick a weekday for the drop-off.` : null;
}

/** The next `days` days from today, with her hours, bookings and open windows. */
export async function calendarDays(ownerId: string, days = 14) {
  const from = centralToday(), to = addDays(from, days - 1);
  const [hours, items] = await Promise.all([ownerHours(ownerId), calendarItems(ownerId, from, to)]);
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(from, i);
    const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
    const its = items.filter((x) => x.day === day);
    return { day, dow, hours: hours[dow], items: its, open: openWindows(hours[dow], its) };
  });
}
