/**
 * Daily work report (2026-12-02, owner: "send me a report every day on how much my assistant worked and what they
 * worked on, and the hours and minutes spent working it, starting from this past Monday").
 *
 * For each assistant and each day (Central): time worked (field_presence.minutes = only time followed by something
 * saved), open time with nothing saved, first/last seen, tasks she finished, tasks she started and hasn't finished,
 * every call/email she logged (organization + how it went), and everything else she saved that day (activity_log).
 * The owner gets it by email + bell every morning for the day before (cron sweep → sendWorkReports). The first run
 * catches up from WORK_REPORT_START. Things done on "See her screen" act as the owner, so they aren't counted for her.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { CALL_OUTCOMES } from "./field-calls";
import { addDays, centralHour, centralToday, dayLabel } from "./field-tasks";

/** Reports start on Monday, Nov 30, 2026 (the owner's ask). */
export const WORK_REPORT_START = "2026-11-30";
/** Sent once the Central clock reaches this hour, for the day before. */
export const WORK_REPORT_HOUR = 6;
const MARK = (ownerId: string) => `field.work_report_last.${ownerId}`;
const APP = () => process.env.NEXT_PUBLIC_APP_URL ?? "https://www.usenearest.com";

/** Friendly words for what she saved (activity_log actions). Anything not listed is left out. */
const SAVED: Record<string, [string, string]> = {
  "field.org_added": ["organization added", "organizations added"],
  "field.org_saved_to_call": ["organization saved to call later", "organizations saved to call later"],
  "field.org_details": ["organization's details updated", "organizations' details updated"],
  "field.org_claimed": ["organization claimed", "organizations claimed"],
  "field.org_shared": ["organization shared with the team", "organizations shared with the team"],
  "field.contact_added": ["contact added", "contacts added"],
  "field.step_booked": ["meeting or drop-off booked", "meetings or drop-offs booked"],
  "field.step_status": ["meeting or drop-off updated", "meetings or drop-offs updated"],
  "field.cards_requested": ["card request sent", "card requests sent"],
  "field.prospect_added": ["professional added", "professionals added"],
  "field.popup_added": ["pop-up added", "pop-ups added"],
  "field.popup_changed": ["pop-up updated", "pop-ups updated"],
  "field.popup_status": ["pop-up status changed", "pop-up statuses changed"],
  "field.placement_saved": ["community placement saved", "community placements saved"],
  "field.placement_edited": ["community placement updated", "community placements updated"],
  "field.placement_agreement": ["placement approval recorded", "placement approvals recorded"],
  "field.dropoff_up": ["poster marked as up", "posters marked as up"],
  "field.dropoff_removed": ["poster marked as taken down", "posters marked as taken down"],
  "field.dropoff_photo": ["placement photo added", "placement photos added"],
  "field.spot_added": ["student spot or event added", "student spots or events added"],
  "field.educator_added": ["video educator added", "video educators added"],
  "field.educator_changed": ["video educator updated", "video educators updated"],
  "field.agreement_sent": ["educator agreement sent", "educator agreements sent"],
  "field.ad_saved": ["ad draft saved", "ad drafts saved"],
  "field.ad_submitted": ["ad sent for approval", "ads sent for approval"],
  "field.task_added": ["task added", "tasks added"],
  "field.task_sent": ["task sent for help", "tasks sent for help"],
  "field.note_posted": ["Note Room post", "Note Room posts"],
  "field.note_reply": ["Note Room reply", "Note Room replies"],
  "field.meeting_set": ["team meeting set", "team meetings set"],
  "field.orientation_ack": ["Start here section read", "Start here sections read"],
  "field.orientation_question": ["question sent", "questions sent"],
};

export type AssistantDay = {
  assistantId: string; name: string; day: string;
  worked: number; open: number; firstAt: string | null; lastAt: string | null;
  finished: { title: string; at: string }[];
  started: { title: string; at: string }[];
  calls: { org: string; kind: string; outcome: string; at: string }[];
  saved: { label: string; n: number }[];
  training: number;
};

/** "2 h 15 min" / "45 min" / "0 min". */
export const hm = (min: number) => { const m = Math.max(0, Math.round(min)); const h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
const onDay = (col: SQL, day: string) => sql`(${col} at time zone 'America/Chicago')::date = ${day}::date`;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

type Helper = { id: string; name: string; user_id: string | null; owner_id: string };

/** The assistants a report covers: one owner's team, or every team (ownerId null — main owner's screen). */
async function helpers(ownerId: string | null): Promise<Helper[]> {
  return (await db.execute(sql`select id, name, user_id, owner_id from team_assistants
    where (status = 'active' or user_id in (select user_id from field_presence where day >= ${WORK_REPORT_START}))
    ${ownerId ? sql`and owner_id = ${ownerId}` : sql``} order by name`)).rows as Helper[];
}

/** One assistant's day. */
export async function assistantDay(a: Helper, day: string): Promise<AssistantDay> {
  const out: AssistantDay = { assistantId: a.id, name: (a.name ?? "").split(" ")[0] || a.name, day, worked: 0, open: 0, firstAt: null, lastAt: null, finished: [], started: [], calls: [], saved: [], training: 0 };
  // Tasks on her list that she finished that day (not ones the owner finished for her).
  const fin = (await db.execute(sql`select title, done_at from field_tasks t
    where (t.assistant_id = ${a.id} ${a.user_id ? sql`or t.completed_by = ${a.user_id}` : sql``})
      and t.status in ('done', 'approved') and t.done_at is not null and ${onDay(sql.raw("t.done_at"), day)}
      and (t.completed_by is null or t.completed_by <> t.owner_id) order by t.done_at`)).rows as { title: string; done_at: string }[];
  out.finished = fin.map((r) => ({ title: r.title, at: iso(r.done_at)! }));
  if (!a.user_id) return out;
  const [p] = (await db.execute(sql`select minutes, pending, idle, first_at, last_at from field_presence where user_id = ${a.user_id} and day = ${day} limit 1`)).rows as { minutes: number; pending: number; idle: number; first_at: string; last_at: string }[];
  if (p) { out.worked = p.minutes ?? 0; out.open = (p.idle ?? 0) + (p.pending ?? 0); out.firstAt = iso(p.first_at); out.lastAt = iso(p.last_at); }
  const st = (await db.execute(sql`select title, started_at from field_tasks t where t.started_by = ${a.user_id} and t.started_at is not null
      and ${onDay(sql.raw("t.started_at"), day)} and t.status not in ('done', 'approved') order by t.started_at`)).rows as { title: string; started_at: string }[];
  out.started = st.map((r) => ({ title: r.title, at: iso(r.started_at)! }));
  const calls = (await db.execute(sql`select coalesce(p.name, 'Organization') as org, f.kind, f.outcome, f.summary, f.at from field_touches f
      left join card_places p on p.id = f.place_id where f.created_by = ${a.user_id} and ${onDay(sql.raw("f.at"), day)} order by f.at`)).rows as { org: string; kind: string; outcome: string | null; summary: string; at: string }[];
  out.calls = calls.map((r) => ({ org: r.org, kind: r.kind, outcome: r.outcome ? CALL_OUTCOMES[r.outcome] ?? r.outcome : (r.summary ?? "").slice(0, 80), at: iso(r.at)! }));
  const acts = (await db.execute(sql`select action, count(*)::int as n from activity_log where actor_user_id = ${a.user_id}
      and ${onDay(sql.raw("created_at"), day)} and action like 'field.%' group by action`)).rows as { action: string; n: number }[];
  out.saved = acts.filter((r) => SAVED[r.action]).map((r) => ({ label: `${r.n} ${SAVED[r.action][r.n === 1 ? 0 : 1]}`, n: r.n }));
  const [t] = (await db.execute(sql`select count(*)::int as n from field_training where user_id = ${a.user_id} and ${onDay(sql.raw("done_at"), day)}`)).rows as { n: number }[];
  out.training = t?.n ?? 0;
  return out;
}

export const didAnything = (d: AssistantDay) => d.worked > 0 || d.open > 0 || d.finished.length > 0 || d.started.length > 0 || d.calls.length > 0 || d.saved.length > 0 || d.training > 0;

/** Every assistant on a team (or every team) for one day. */
export async function teamDay(ownerId: string | null, day: string): Promise<AssistantDay[]> {
  const hs = await helpers(ownerId);
  return Promise.all(hs.map((h) => assistantDay(h, day)));
}

/** Hours worked per assistant per day, from..to (inclusive) — the "since Monday" table. */
export async function hoursGrid(ownerId: string | null, from: string, to: string) {
  const hs = await helpers(ownerId);
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  const ids = hs.map((h) => h.user_id).filter((x): x is string => !!x);
  const rows = ids.length ? (await db.execute(sql`select user_id, day, minutes from field_presence where day between ${from} and ${to}
      and user_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)).rows as { user_id: string; day: string; minutes: number }[] : [];
  const m = new Map(rows.map((r) => [`${r.user_id}|${r.day}`, r.minutes ?? 0]));
  // Weekends only show when someone worked.
  const shown = days.filter((d) => { const wd = new Date(`${d}T12:00:00Z`).getUTCDay(); return (wd !== 0 && wd !== 6) || hs.some((h) => (m.get(`${h.user_id}|${d}`) ?? 0) > 0); });
  return { days: shown, people: hs.map((h) => { const per = shown.map((d) => (h.user_id ? m.get(`${h.user_id}|${d}`) ?? 0 : 0)); return { id: h.id, name: (h.name ?? "").split(" ")[0] || h.name, per, total: per.reduce((a, b) => a + b, 0) }; }) };
}

/** The report as plain paragraphs (email + bell). */
export function reportLines(d: AssistantDay): string[] {
  const head = `${d.name} — ${dayLabel(d.day)}`;
  if (!didAnything(d)) return [`${head}: didn't sign in or work.`];
  const lines = [`${head}: worked ${hm(d.worked)}${d.firstAt && d.lastAt ? ` (first seen ${clock(d.firstAt)}, last seen ${clock(d.lastAt)})` : ""}.${d.open > 0 ? ` Another ${hm(d.open)} open with nothing saved — not counted.` : ""}`];
  lines.push(d.finished.length ? `Finished ${d.finished.length} task${d.finished.length === 1 ? "" : "s"}: ${d.finished.map((t) => `${t.title} (${clock(t.at)})`).join("; ")}.` : "Finished no tasks.");
  if (d.started.length) lines.push(`Started, not finished yet: ${d.started.map((t) => t.title).join("; ")}.`);
  if (d.calls.length) lines.push(`Calls and emails logged (${d.calls.length}): ${d.calls.map((c) => `${c.org} — ${c.outcome} (${clock(c.at)})`).join("; ")}.`);
  const also = [...d.saved.map((s) => s.label), ...(d.training ? [`${d.training} training step${d.training === 1 ? "" : "s"}`] : [])];
  if (also.length) lines.push(`Also: ${also.join(", ")}.`);
  return lines;
}

/**
 * Cron: each owner with assistants gets the report for every day since the last one sent (first run: from
 * WORK_REPORT_START), once the Central clock reaches WORK_REPORT_HOUR. Weekend days are skipped when nobody worked.
 * The day marker is claimed in one statement before sending, so two overlapping runs never send twice.
 */
export async function sendWorkReports() {
  if (centralHour() < WORK_REPORT_HOUR) return { sent: 0 };
  const yesterday = addDays(centralToday(), -1);
  const owners = (await db.execute(sql`select distinct a.owner_id as id, u.email, u.first_name from team_assistants a
      join admin_members m on m.user_id = a.owner_id and m.active = true join users u on u.id = a.owner_id`)).rows as { id: string; email: string | null; first_name: string | null }[];
  let sent = 0;
  for (const o of owners) {
    const [cur] = (await db.execute(sql`select value->>'day' as day from platform_settings where key = ${MARK(o.id)} limit 1`)).rows as { day: string | null }[];
    const last = cur?.day ?? addDays(WORK_REPORT_START, -1);
    if (last >= yesterday) continue;
    const claim = cur
      ? await db.execute(sql`update platform_settings set value = ${JSON.stringify({ day: yesterday })}::jsonb, updated_at = now() where key = ${MARK(o.id)} and value->>'day' = ${last} returning key`)
      : await db.execute(sql`insert into platform_settings (key, value) values (${MARK(o.id)}, ${JSON.stringify({ day: yesterday })}::jsonb) on conflict do nothing returning key`);
    if (!claim.rows.length) continue;
    const lines: string[] = [];
    let total = 0;
    for (let d = addDays(last, 1); d <= yesterday; d = addDays(d, 1)) {
      const team = await teamDay(o.id, d);
      const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
      if ((wd === 0 || wd === 6) && !team.some(didAnything)) continue;
      for (const a of team) { lines.push(...reportLines(a), ""); total += a.worked; }
    }
    if (!lines.length) continue;
    const span = addDays(last, 1) === yesterday ? dayLabel(yesterday) : `${dayLabel(addDays(last, 1))} – ${dayLabel(yesterday)}`;
    const title = `Work report: ${span}`;
    const body = [`Total worked: ${hm(total)}.`, "", ...lines].join("\n").trim();
    const { notifyAdmins } = await import("@/lib/outreach");
    await notifyAdmins({ kind: "field", title, body: body.slice(0, 4000), href: `/admin/field/reports?day=${yesterday}#work-day` }, [o.id]).catch(() => undefined);
    const { sendEmail } = await import("@/lib/email");
    await sendEmail({ to: o.email, subject: title, eyebrow: "Field team", heading: title, lines: [`Total worked: ${hm(total)}.`, ...lines.filter(Boolean)], button: { label: "Open the full report", url: `${APP()}/admin/field/reports?day=${yesterday}#work-day` } }).catch(() => undefined);
    sent++;
  }
  return { sent };
}
