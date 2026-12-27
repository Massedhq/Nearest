import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, hubSchools, hubContacts, hubNotes, hubSuggestions, hubEmployees } from "@/db";
import { currentHubEmployee } from "./auth";
import { getViewer } from "@/lib/viewer";
import { notifyAdmins } from "@/lib/outreach";
import { logActivity } from "@/lib/log";

/* ── Counselors Outreach Corner (Nearest Hub) — data and rules (2026-12-27, owner) ── */

export const HUB_PATH = "/hub";
export const SCHOOL_KINDS = [
  { id: "high_school", label: "High school" },
  { id: "college", label: "College / university" },
  { id: "trade_school", label: "Trade school" },
  { id: "other", label: "Other" },
] as const;
export const kindLabel = (k: string) => SCHOOL_KINDS.find((x) => x.id === k)?.label ?? "School";
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const INTEREST = [
  { id: "unknown", label: "Not asked yet" },
  { id: "interested", label: "Interested" },
  { id: "maybe", label: "Maybe" },
  { id: "not_interested", label: "Not interested" },
] as const;
export const TITLE_IDEAS = ["Counselor", "Lead counselor", "College & career counselor", "Career & technical counselor", "Academic advisor", "Admissions advisor", "Student services", "Principal / assistant principal", "Office manager / front desk"];
export const STATUS_LABEL: Record<string, string> = { collecting: "Collecting info", ready: "Ready to contact", not_interested: "Not interested" };

export type HubActor = { kind: "employee" | "owner"; id: string; name: string; adminUserId: string | null };

/** Who is working in the Hub right now: a signed-in Hub employee, or an owner/staff member (from admin). */
export async function hubActor(): Promise<HubActor | null> {
  // Working from an admin page → the owner first; from the Hub → the Hub employee first.
  let fromAdmin = false;
  try { const { headers } = await import("next/headers"); fromAdmin = new URL((await headers()).get("referer") ?? "", "https://x").pathname.startsWith("/admin"); } catch { /* not in a request */ }
  const asEmployee = async (): Promise<HubActor | null> => {
    const e = await currentHubEmployee();
    return e ? { kind: "employee", id: e.id, name: `${e.firstName} ${e.lastName}`.trim() + ` (${e.employeeNo})`, adminUserId: null } : null;
  };
  const asOwner = async (): Promise<HubActor | null> => {
    const v = await getViewer().catch(() => null);
    return v?.admin?.active && v.user ? { kind: "owner", id: v.user.id, name: `${v.user.firstName ?? ""} ${v.user.lastName ?? ""}`.trim() || "Nearest", adminUserId: v.user.id } : null;
  };
  return fromAdmin ? (await asOwner()) ?? (await asEmployee()) : (await asEmployee()) ?? (await asOwner());
}
export const log = (a: HubActor, action: string, targetType: string, targetId: string, after?: unknown) =>
  logActivity({ actorUserId: a.adminUserId, action: `hub.${action}`, targetType, targetId, after: { by: a.name, ...(after && typeof after === "object" ? after : {}) } }).catch((e) => console.error("hub log", e));

/* ── A complete counselor contact = name, title, phone, email, the days they're in and their office hours ── */
type ContactLike = { name: string | null; title: string | null; phone: string | null; email: string | null; days: string[]; hoursFrom: string | null; hoursTo: string | null };
export function missingFor(c: ContactLike) {
  const m: string[] = [];
  if (!c.name?.trim()) m.push("name");
  if (!c.title?.trim()) m.push("title");
  if (!c.phone?.trim()) m.push("phone");
  if (!c.email?.trim()) m.push("email");
  if (!c.days?.length) m.push("days in the office");
  if (!c.hoursFrom || !c.hoursTo) m.push("office hours");
  return m;
}
export const isComplete = (c: ContactLike) => missingFor(c).length === 0;

/** After any change to a school's contacts: Ready to contact when one contact is complete (owners told once). */
export async function recomputeReady(schoolId: string) {
  const s = await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, schoolId) });
  if (!s) return;
  const cs = await db.select().from(hubContacts).where(eq(hubContacts.schoolId, schoolId));
  const ready = cs.some(isComplete);
  if (ready && s.status === "collecting") {
    await db.update(hubSchools).set({ status: "ready", readyAt: s.readyAt ?? new Date() }).where(eq(hubSchools.id, schoolId));
    if (!s.readyNotifiedAt) {
      const [claim] = await db.update(hubSchools).set({ readyNotifiedAt: new Date() }).where(and(eq(hubSchools.id, schoolId), sql`${hubSchools.readyNotifiedAt} is null`)).returning({ id: hubSchools.id });
      if (claim) await notifyAdmins({ kind: "hub_ready", title: `${s.name}${s.city ? ` (${s.city})` : ""} is ready to contact`, body: "A full counselor contact was added in the Counselors Outreach Corner.", href: `/admin/hub/school/${s.id}` }).catch((e) => console.error("hub notify", e));
    }
  } else if (!ready && s.status === "ready") {
    await db.update(hubSchools).set({ status: "collecting" }).where(eq(hubSchools.id, schoolId));
  }
}

/* ── Lists ── */
export type SchoolFilters = { q?: string; kind?: string; status?: string; city?: string };
export function readFilters(sp: Record<string, string | string[] | undefined>): SchoolFilters {
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || undefined; };
  return { q: one("q"), kind: one("kind"), status: one("status"), city: one("city") };
}

export async function listSchools(f: SchoolFilters) {
  const where = [];
  if (f.kind) where.push(eq(hubSchools.kind, f.kind));
  if (f.status) where.push(eq(hubSchools.status, f.status));
  if (f.city) where.push(ilike(hubSchools.city, f.city));
  if (f.q) {
    const like = `%${f.q}%`;
    where.push(or(ilike(hubSchools.name, like), ilike(hubSchools.city, like), ilike(hubSchools.district, like),
      sql`exists (select 1 from hub_contacts c where c.school_id = ${hubSchools.id} and (c.name ilike ${like} or c.email ilike ${like}))`));
  }
  const schools = await db.select().from(hubSchools).where(where.length ? and(...where) : undefined)
    .orderBy(sql`case ${hubSchools.status} when 'ready' then 0 when 'collecting' then 1 else 2 end`, asc(hubSchools.city), asc(hubSchools.name)).limit(500);
  const ids = schools.map((s) => s.id);
  const contacts = ids.length ? await db.select().from(hubContacts).where(inArray(hubContacts.schoolId, ids)).orderBy(asc(hubContacts.position), asc(hubContacts.createdAt)) : [];
  return schools.map((s) => {
    const cs = contacts.filter((c) => c.schoolId === s.id);
    const main = cs[0] ?? null;
    return { ...s, contacts: cs.length, main, missing: main ? missingFor(main) : ["a counselor"] };
  });
}

export async function hubCounts() {
  const r = await db.execute<{ status: string; n: number }>(sql`select status, count(*)::int n from hub_schools group by status`);
  const by: Record<string, number> = {};
  for (const x of r.rows) by[x.status] = Number(x.n);
  const [{ n: people }] = (await db.execute<{ n: number }>(sql`select count(*)::int n from hub_contacts`)).rows;
  return { total: Object.values(by).reduce((a, b) => a + b, 0), ready: by.ready ?? 0, collecting: by.collecting ?? 0, notInterested: by.not_interested ?? 0, people: Number(people) };
}

export async function schoolDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const s = await db.query.hubSchools.findFirst({ where: eq(hubSchools.id, id) });
  if (!s) return null;
  const [contacts, notes] = await Promise.all([
    db.select().from(hubContacts).where(eq(hubContacts.schoolId, id)).orderBy(asc(hubContacts.position), asc(hubContacts.createdAt)),
    db.select().from(hubNotes).where(eq(hubNotes.schoolId, id)).orderBy(desc(hubNotes.createdAt)),
  ]);
  return { school: s, contacts, notes };
}

/** Same school already in the Hub? (name + city, case and spacing ignored) */
export async function findDuplicate(name: string, city: string, notId?: string) {
  const r = await db.execute<{ id: string; name: string }>(sql`select id, name from hub_schools where lower(regexp_replace(name, '\\s+', ' ', 'g')) = lower(regexp_replace(${name.trim()}, '\\s+', ' ', 'g')) and lower(coalesce(city, '')) = lower(${city.trim()}) ${notId ? sql`and id <> ${notId}::uuid` : sql``} limit 1`);
  return r.rows[0] ?? null;
}

export const listEmployees = () => db.select().from(hubEmployees).orderBy(asc(hubEmployees.employeeNo));

/* ── Suggestion box: anyone in the Hub can add an idea; owners mark it planned/done or remove it ── */
const NEAREST_IDEAS: [string, string][] = [
  ["assign", "Give each employee their own schools or cities, so two people never call the same counselor."],
  ["call-log", "A call log on every school — no answer, left a voicemail, talked to someone — with a call-back day that shows on Today."],
  ["voicemail", "The phone script and the voicemail to leave for counselors, right on each school (coming next)."],
  ["info-link", "A link to send counselors that explains what Nearest is and how it helps their students, like the Supporters page (coming next)."],
  ["school-list", "Pick the school from Nearest's school directory while typing, so the name, city and district fill in by themselves."],
  ["district", "A spot for the district office contact — many high schools need the district's OK before a counselor can share anything with students."],
  ["busy-weeks", "Note each school's busy weeks (testing, breaks, graduation) so we call when counselors can actually talk."],
  ["students", "Show how many students from each school have voted or signed up on Nearest — a strong reason for the counselor to say yes."],
  ["report", "A daily report for owners: hours worked and the schools and contacts each employee added."],
];
export async function ensureSuggestions() {
  await db.insert(hubSuggestions).values(NEAREST_IDEAS.map(([k, body]) => ({ body, fromName: "Nearest", fromKind: "nearest", seedKey: k }))).onConflictDoNothing();
}
export async function listSuggestions() {
  await ensureSuggestions().catch(() => {});
  return db.select().from(hubSuggestions).orderBy(sql`case ${hubSuggestions.status} when 'open' then 0 when 'planned' then 1 when 'done' then 2 else 3 end`, desc(hubSuggestions.createdAt));
}
export const SUGGESTION_STATUS: Record<string, string> = { open: "New", planned: "Planned", done: "Done", dismissed: "Not now" };

/** "08:30" → "8:30 AM" */
export function hourLabel(t: string | null | undefined) {
  if (!t || !/^\d{2}:\d{2}$/.test(t)) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
export function officeLine(c: { days: string[]; hoursFrom: string | null; hoursTo: string | null; bestTime?: string | null }) {
  const days = DAYS.filter((d) => c.days.includes(d));
  const dayText = days.length === 5 && !c.days.includes("Sat") && !c.days.includes("Sun") ? "Mon–Fri" : days.join(", ");
  const hours = c.hoursFrom && c.hoursTo ? `${hourLabel(c.hoursFrom)}–${hourLabel(c.hoursTo)}` : "";
  return [dayText, hours].filter(Boolean).join(" · ");
}

/* ── Team feed (2026-12-27, owner): everything anyone added, so nobody calls the same place twice ── */
export const FEED_ACTIONS: Record<string, string> = {
  "hub.school_added": "added the school",
  "hub.contact_added": "added a contact at",
  "hub.contact_updated": "updated a contact at",
  "hub.note_added": "left a note on",
  "hub.school_not_interested": "marked not interested:",
  "hub.school_reopened": "marked interested again:",
};
export type FeedItem = { id: number; at: Date; by: string; verb: string; schoolId: string | null; school: string; person: string | null; title: string | null; city: string | null };

/** The latest team activity (newest first), with each school linked when it's still in the Hub. */
export async function teamFeed(limit = 30): Promise<FeedItem[]> {
  const r = await db.execute<{ id: number; created_at: string; action: string; by: string | null; school_id: string | null; school: string | null; city: string | null; person: string | null; title: string | null; logged_school: string | null; logged_person: string | null }>(sql`
    select l.id, l.created_at, l.action, l.after->>'by' as by,
      coalesce(s1.id, s2.id, s3.id)::text as school_id,
      coalesce(s1.name, s2.name, s3.name) as school,
      coalesce(s1.city, s2.city, s3.city) as city,
      c.name as person, c.title as title,
      coalesce(l.after->>'school', l.after->>'name') as logged_school,
      l.after->>'name' as logged_person
    from activity_log l
    left join hub_schools s1 on l.target_type = 'hub_school' and s1.id::text = l.target_id
    left join hub_contacts c on l.target_type = 'hub_contact' and c.id::text = l.target_id
    left join hub_schools s2 on s2.id = c.school_id
    left join hub_notes n on l.target_type = 'hub_note' and n.id::text = l.target_id
    left join hub_schools s3 on s3.id = n.school_id
    where l.action in (${sql.join(Object.keys(FEED_ACTIONS).map((k) => sql`${k}`), sql`, `)})
    order by l.created_at desc, l.id desc
    limit ${limit}`);
  return r.rows.map((x) => {
    const isContact = x.action.startsWith("hub.contact_");
    return {
      id: Number(x.id), at: new Date(x.created_at), by: (x.by ?? "Someone").replace(/\s*\(H\d+\)$/, ""), verb: FEED_ACTIONS[x.action] ?? x.action,
      schoolId: x.school_id, school: x.school ?? x.logged_school ?? "a school that was deleted",
      person: isContact ? (x.person ?? x.logged_person) : null, title: isContact ? x.title : null, city: x.city,
    };
  });
}
