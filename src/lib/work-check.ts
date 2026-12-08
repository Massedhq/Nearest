import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, teamAssistants, users, assistantLockViews } from "@/db";
import { chicagoToUtc } from "./time";

/**
 * WORK CHECK (2026-12-03, owner). An owner sets a date and a minimum amount of logged work for an assistant. When the
 * date comes, the assistant's total logged work (field_presence.minutes — the same "worked" time the daily report uses)
 * is saved. Below the minimum → status "ended": the assistant is locked out and only ever sees the termination notice
 * (/outreach/ended, a black screen with the notice box). At or above → "passed", nothing changes. The owner gets a bell
 * and an email either way, and can cancel a check before it runs or restore access after.
 * The check runs from the cron sweep AND the moment the assistant opens anything (teamAssistantFor), so there's no gap.
 */
type Row = typeof teamAssistants.$inferSelect;

export const NOTICE_TITLE = "NOTICE OF TERMINATION";
/** The owner's wording. {date} = the effective date, {minutes} = the logged work saved at the check. */
export const NOTICE_TEMPLATE = [
  "Your working relationship with Nearest has been terminated, effective {date}.",
  "Despite receiving payment in advance, the agreed-upon work hours and responsibilities have not been fulfilled. Our records reflect a total of {minutes} of logged activity during your assigned work period.",
  "As a result, we will no longer require your services, and your access to the Nearest platform has been revoked.",
  "Thank you for your time. We wish you the best in your future endeavors.",
].join("\n\n");
export const NOTICE_SIGNATURE = "Nearest Management";

/** 34 → "34 minutes"; 125 → "2 hours 5 minutes". */
export function workText(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  const hh = h ? `${h} hour${h === 1 ? "" : "s"}` : "";
  const mm = `${m} minute${m === 1 ? "" : "s"}`;
  return h ? (m ? `${hh} ${mm}` : hh) : mm;
}
const longDate = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" });
export const renderNotice = (at: Date, minutes: number) => NOTICE_TEMPLATE.replace("{date}", longDate(at)).replace("{minutes}", workText(minutes));

/** Everything this person has logged as worked, all days. */
export async function totalWorked(userId: string | null | undefined) {
  if (!userId) return 0;
  const r = (await db.execute(sql`select coalesce(sum(minutes), 0)::int as m from field_presence where user_id = ${userId}`)).rows[0] as { m: number } | undefined;
  return Number(r?.m ?? 0);
}

/** Run one assistant's check if its time has come. Claimed in one statement, so it only ever runs once. */
export async function runWorkCheck(row: Row, now = new Date()): Promise<"ended" | "passed" | null> {
  if (row.checkStatus !== "scheduled" || !row.checkAt || row.checkAt.getTime() > now.getTime() || row.status !== "active") return null;
  const minutes = await totalWorked(row.userId);
  const need = row.checkMinMinutes ?? 120;
  const ended = minutes < need;
  const [done] = await db.update(teamAssistants).set(ended
    ? { checkStatus: "ended", status: "ended", endedAt: now, endedMinutes: minutes, endNotice: renderNotice(now, minutes) }
    : { checkStatus: "passed", endedMinutes: minutes })
    .where(and(eq(teamAssistants.id, row.id), eq(teamAssistants.checkStatus, "scheduled"))).returning();
  if (!done) return null;
  const { logActivity } = await import("./log");
  await logActivity({ actorUserId: row.ownerId, action: ended ? "team.assistant_ended" : "team.work_check_passed", targetType: "team_assistant", targetId: row.id,
    after: { name: row.name, loggedMinutes: minutes, neededMinutes: need } });
  const title = ended ? `${row.name}'s access was ended` : `${row.name} passed the work check`;
  const body = ended
    ? `Work check: ${workText(minutes)} logged — ${workText(need)} needed. She's locked out and sees the termination notice when she signs in. You can restore her access on Field team → My assistants.`
    : `Work check: ${workText(minutes)} logged — ${workText(need)} needed. Nothing changed.`;
  const { notifyAdmins } = await import("./outreach");
  await notifyAdmins({ kind: "team", title, body, href: "/admin/field/team" }, [row.ownerId]).catch(() => undefined);
  const o = await db.query.users.findFirst({ where: eq(users.id, row.ownerId), columns: { email: true } });
  const { sendEmail } = await import("./email");
  await sendEmail({ to: o?.email, subject: title, eyebrow: "Field team", heading: title, lines: [body] }).catch(() => undefined);
  return ended ? "ended" : "passed";
}

/** Cron sweep: every check whose time has come. */
export async function runWorkChecks(now = new Date()) {
  const due = await db.select().from(teamAssistants).where(and(eq(teamAssistants.checkStatus, "scheduled"), sql`${teamAssistants.checkAt} <= ${now}`));
  let ended = 0, passed = 0;
  for (const r of due) { const x = await runWorkCheck(r, now); if (x === "ended") ended++; if (x === "passed") passed++; }
  return { ended, passed };
}

/** The ended assistant row for this login (the termination notice is all they ever see). */
export async function endedAssistantFor(userId: string | null | undefined) {
  if (!userId) return null;
  return (await db.query.teamAssistants.findFirst({ where: and(eq(teamAssistants.userId, userId), eq(teamAssistants.status, "ended")) })) ?? null;
}

/** "iPhone · Safari" style label from a user agent. */
export function deviceLabel(ua: string | null | undefined) {
  const u = ua ?? "";
  const dev = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android phone" : /Macintosh/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows computer" : u ? "Other device" : "Unknown device";
  const br = /Edg\//.test(u) ? "Edge" : /CriOS|Chrome\//.test(u) ? "Chrome" : /FxiOS|Firefox\//.test(u) ? "Firefox" : /Safari\//.test(u) ? "Safari" : "";
  return br ? `${dev} · ${br}` : dev;
}

/**
 * She signed in and the termination notice opened (2026-12-08, owner): save it and tell the owner. Opens within 10
 * minutes of the last one count once (refreshes). The owner gets a bell every time it's saved and an email for the
 * first one each day (Central).
 */
export async function recordLockView(row: Row, ip: string | null, ua: string | null, now = new Date()) {
  const last = (await db.execute(sql`select at from assistant_lock_views where assistant_id = ${row.id} order by at desc limit 1`)).rows[0] as { at: string } | undefined;
  if (last && now.getTime() - new Date(last.at).getTime() < 10 * 60 * 1000) return false;
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const firstToday = !last || day(new Date(last.at)) !== day(now);
  const device = deviceLabel(ua);
  await db.insert(assistantLockViews).values({ assistantId: row.id, userId: row.userId, ip: ip?.slice(0, 64) ?? null, device, at: now });
  const when = now.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const title = `${row.name} signed in and saw the termination notice`;
  const body = `${when} on ${device}. She's still locked out — that screen is all she can see. Every try is listed under her name on Field team → My assistants.`;
  const { notifyAdmins } = await import("./outreach");
  await notifyAdmins({ kind: "team", title, body, href: "/admin/field/team" }, [row.ownerId]).catch(() => undefined);
  if (firstToday) {
    const o = await db.query.users.findFirst({ where: eq(users.id, row.ownerId), columns: { email: true } });
    const { sendEmail } = await import("./email");
    await sendEmail({ to: o?.email, subject: title, eyebrow: "Field team", heading: title, lines: [body] }).catch(() => undefined);
  }
  return true;
}

/** Every lockout view for these assistants, newest first. */
export async function lockViews(assistantIds: string[]) {
  const out = new Map<string, { at: Date; device: string | null }[]>();
  if (!assistantIds.length) return out;
  const rows = (await db.execute(sql`select assistant_id, at, device from assistant_lock_views
    where assistant_id in (${sql.join(assistantIds.map((i) => sql`${i}`), sql`, `)}) order by at desc limit 500`)).rows as { assistant_id: string; at: string; device: string | null }[];
  for (const r of rows) { const l = out.get(r.assistant_id) ?? []; l.push({ at: new Date(r.at), device: r.device }); out.set(r.assistant_id, l); }
  return out;
}

/**
 * The owner's Monday rule (2026-12-03): Nicky (Nicole) on the main owner's team — Monday, December 7, 2026 at 12:00 AM
 * Central, at least 2 hours of logged work. Set once (marker), only if she has no check yet; the owner can change or
 * cancel it on My assistants.
 */
export async function ensureMondayCheck() {
  const MARK = "field.work_check_2026_12_07";
  const seen = (await db.execute(sql`select 1 from platform_settings where key = ${MARK}`)).rows.length;
  if (seen) return;
  const { mainOwnerId } = await import("./partner");
  const owner = await mainOwnerId();
  if (!owner) return;
  const rows = await db.select().from(teamAssistants).where(and(eq(teamAssistants.ownerId, owner), eq(teamAssistants.status, "active")));
  const nicky = rows.find((r) => /^(nick|nicky|nikki|nikky|nicki|nicole)\b/i.test(r.name.trim()) || /^nicole\b/i.test((r.legalName ?? "").trim()));
  if (nicky && !nicky.checkStatus) {
    await db.update(teamAssistants).set({ checkAt: chicagoToUtc("2026-12-07", "00:00"), checkMinMinutes: 120, checkStatus: "scheduled" }).where(eq(teamAssistants.id, nicky.id));
  }
  await db.execute(sql`insert into platform_settings (key, value) values (${MARK}, ${JSON.stringify({ at: new Date().toISOString(), assistant: nicky?.id ?? null })}::jsonb) on conflict (key) do nothing`);
}
