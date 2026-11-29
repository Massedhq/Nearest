import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, fieldTasks, fieldTaskCalls, fieldTouches, teamAssistants, cardPlaces } from "@/db";
import { centralToday, dayLabel } from "./field-tasks";

/**
 * Call log for organizations (2026-11-28, owner). Every try is saved on the organization's timeline with how it went.
 * A call-back day becomes a task ("Call back <org>") for whoever works the organization, on that day. Logging the
 * next call on that organization finishes the open call-back task with the call as its report.
 */
export const CALL_OUTCOMES: Record<string, string> = {
  no_answer: "No answer",
  voicemail: "Left voicemail",
  front_desk: "Left message with front desk",
  talked: "Talked to someone",
  emailed: "Emailed",
  not_interested: "Not interested",
};
/** Tries that didn't reach anyone. */
export const NO_REACH = ["no_answer", "voicemail", "front_desk"];
/** After this many tries in a row with nobody reached, the plan says to visit or email instead. */
export const TRY_ANOTHER_WAY_AFTER = 3;

/** The team_assistants row of whoever works an organization (null when the owner works it). */
export async function workerAssistantId(ownerId: string, workerUserId: string | null) {
  if (!workerUserId) return null;
  const [r] = await db.select({ id: teamAssistants.id }).from(teamAssistants)
    .where(and(eq(teamAssistants.ownerId, ownerId), eq(teamAssistants.userId, workerUserId), eq(teamAssistants.status, "active"))).limit(1);
  return r?.id ?? null;
}

/** Tries in a row (newest first) with nobody reached. */
export async function triesInARow(placeId: string) {
  const rows = await db.select({ outcome: fieldTouches.outcome }).from(fieldTouches)
    .where(and(eq(fieldTouches.placeId, placeId), sql`${fieldTouches.outcome} is not null`)).orderBy(sql`${fieldTouches.at} desc`).limit(20);
  let n = 0;
  for (const r of rows) { if (NO_REACH.includes(r.outcome ?? "")) n++; else break; }
  return n;
}

type Place = typeof cardPlaces.$inferSelect;
export type CallInput = {
  place: Place; ownerId: string; by: { id: string; assistantId: string | null; ownerView: boolean };
  how: string; outcome: string; person: string | null; contactId: string | null; note: string | null; at: Date; callBackOn: string | null;
};

/** Save one call (timeline row), finish any open call-back task for this organization, and set the next call-back task. */
export async function logCall(v: CallInput) {
  const label = CALL_OUTCOMES[v.outcome];
  const summary = [label + (v.person ? ` — ${v.person}` : ""), v.note, v.callBackOn ? `Call back ${dayLabel(v.callBackOn)}.` : null].filter(Boolean).join(". ").replace(/\.\./g, ".");
  const [touch] = await db.insert(fieldTouches).values({ placeId: v.place.id, contactId: v.contactId, kind: v.how, summary, outcome: v.outcome, callBackOn: v.callBackOn, at: v.at, createdBy: v.by.id }).returning();

  // The call is the report for any call-back task already open on this organization.
  const open = await db.select().from(fieldTasks).where(and(eq(fieldTasks.placeId, v.place.id), inArray(fieldTasks.status, ["todo", "work", "back"])));
  for (const t of open) {
    await db.insert(fieldTaskCalls).values({ taskId: t.id, at: v.at, how: v.how, orgName: v.place.name, address: v.place.address ?? [v.place.street, v.place.zip].filter(Boolean).join(" "), placeId: v.place.id,
      person: v.person ?? "", outcome: label, notes: v.note, nextStep: v.callBackOn ? `Call back ${dayLabel(v.callBackOn)}` : null });
    await db.update(fieldTasks).set({ status: "done", doneAt: new Date(), startedAt: t.startedAt ?? new Date(), summary: `${label}${v.note ? ` — ${v.note}` : ""}`, updatedAt: new Date() }).where(eq(fieldTasks.id, t.id));
  }

  let taskId: string | null = null;
  const tries = await triesInARow(v.place.id);
  if (v.callBackOn && v.outcome !== "not_interested") {
    const worker = v.place.openToClaim ? null : (v.place.assignedTo ?? v.place.createdBy);
    const assistantId = v.by.assistantId ?? (await workerAssistantId(v.ownerId, worker));
    const another = tries >= TRY_ANOTHER_WAY_AFTER;
    const [task] = await db.insert(fieldTasks).values({
      ownerId: v.ownerId, assistantId, placeId: v.place.id, kind: "calls", dueDate: v.callBackOn, priority: another ? "high" : "normal",
      title: another ? `Try another way: ${v.place.name}` : `Call back ${v.place.name}`,
      why: another ? `No one answered the last ${tries} tries. Last: ${label}.` : `Last try: ${label}${v.person ? ` (${v.person})` : ""}.`,
      steps: [
        ...(another ? ["Stop by in person, or email the program manager instead of calling"] : [`Call ${v.place.name}${v.place.contact ? ` — ${v.place.contact}` : ""}`]),
        ...(v.note ? [`Last note: ${v.note}`] : []),
        "Open the organization and tap Log a call — that finishes this task",
      ],
      source: v.by.ownerView ? "owner" : "assistant", createdBy: v.by.id,
    }).returning();
    taskId = task.id;
    await db.update(fieldTouches).set({ taskId }).where(eq(fieldTouches.id, touch.id));
  }
  return { touch, taskId, tries, finished: open.length, label };
}

/** Organizations in an owner's area that need a different approach: N+ tries in a row with nobody reached and no call-back set. */
export async function tryAnotherWay(ownerId: string, placeOwnerSql: ReturnType<typeof sql.raw>) {
  return (await db.execute(sql`select p.id, p.name from card_places p
    where ${placeOwnerSql} = ${ownerId} and p.active
      and not exists (select 1 from field_tasks t where t.place_id = p.id and t.status in ('todo','work','back'))
      and (select count(*) from (select f.outcome from field_touches f where f.place_id = p.id and f.outcome is not null order by f.at desc limit ${TRY_ANOTHER_WAY_AFTER}) x
           where x.outcome in ('no_answer','voicemail','front_desk')) >= ${TRY_ANOTHER_WAY_AFTER}
    limit 5`)).rows as { id: string; name: string }[];
}

