import "server-only";
import { logActivity } from "@/lib/log";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, fieldTasks, fieldPlanSettings, teamAssistants, adminMembers, fieldTraining, educators } from "@/db";
import { recruitNext, upcoming, cardSupply, PLACE_OWNER } from "./field";
import { LESSONS } from "./training";
import { fieldGoals } from "./field-goals";
import { assistantsOf, centralToday, centralHour, centralWeekday, planSettings, tellAssistant, tellOwnerTask, hourLabel } from "./field-tasks";

/**
 * Daily AI plan (2026-11-23; rebuilt 2026-11-28, owner: "there are more than two things that need to be done").
 * Each weekday at the owner's send hour (Central) EACH assistant gets her own day (about `hours` of work) covering
 * every job in the Field team workspace, from real data in the owner's area:
 *   must-dos first — call-backs from her reports, drop-offs/meetings in the next 2 days, cards given but not delivered,
 *   professionals she invited who haven't signed up, ads sent back for changes;
 *   the core of the day — organizations & GRANTED cards (new youth programs, check-ins with places gone quiet),
 *   schools & counselors, professionals where students voted;
 *   at most TWO of the side jobs a day, taking turns by day and assistant — pop-ups (only while the month's goal is
 *   open), video educators (only while the goal is open), a new ad to prepare, Google Trends research, training.
 * Pop-ups and educators are never more than one task each a day. With ANTHROPIC_API_KEY the AI only rewrites the
 * wording and steps of that same list (same jobs, same order); without it the rule wording is used. The owner's
 * repeating tasks are copied first. Each assistant is told her own plan; the owner gets one copy of all of them.
 */
type PlanTask = { title: string; why: string; steps: string[]; kind: string; time: string };
type Assistant = { id: string; userId: string | null; name: string | null; email: string | null };

async function context(ownerId: string, a: Assistant) {
  const me = a.userId;
  const [votes, soon, supply, goals] = await Promise.all([recruitNext(ownerId, 12), upcoming(ownerId), cardSupply(ownerId), fieldGoals()]);
  const callbacks = (await db.execute(sql`select c.org_name as org, c.address, c.person, c.next_step as next, c.outcome
    from field_task_calls c join field_tasks t on t.id = c.task_id
    where t.owner_id = ${ownerId} and (t.assistant_id is null or t.assistant_id = ${a.id}) and c.at > now() - interval '10 days'
      and c.outcome in ('Call back', 'No answer / voicemail', 'Interested', 'Pop-up possible')
    order by c.at desc limit 8`)).rows as { org: string; address: string; person: string; next: string | null; outcome: string }[];
  const done = me ? await db.select({ lesson: fieldTraining.lesson, step: fieldTraining.step }).from(fieldTraining).where(eq(fieldTraining.userId, me)) : [];
  const nextLesson = LESSONS.find((l) => done.filter((d) => d.lesson === l.id).length < l.steps.length) ?? null;
  const edus = await db.select({ name: educators.name, status: educators.status }).from(educators).where(and(eq(educators.ownerId, ownerId), sql`${educators.status} in ('found','talking')`)).limit(5);
  const planned = (await db.execute(sql`select name from field_popups where owner_id = ${ownerId} and status = 'planned' and starts_at > now() order by starts_at limit 3`)).rows as { name: string }[];
  // Organizations she works (her own, shared, or open) that have gone quiet for a week.
  const quiet = (await db.execute(sql`select p.name, c.name as city from card_places p left join cities c on c.id = p.city_id
    where ${PLACE_OWNER} = ${ownerId} and p.active and (p.open_to_claim or p.shared or coalesce(p.assigned_to, p.created_by) = ${me ?? ownerId})
      and coalesce((select max(t.at) from field_touches t where t.place_id = p.id), p.created_at) < now() - interval '7 days'
      and coalesce((select t.outcome from field_touches t where t.place_id = p.id and t.outcome is not null order by t.at desc limit 1), '') <> 'not_interested'
      and not exists (select 1 from field_tasks k where k.place_id = p.id and k.status in ('todo','work','back'))
    order by coalesce((select max(t.at) from field_touches t where t.place_id = p.id), p.created_at) limit 6`)).rows as { name: string; city: string | null }[];
  // Cards given to an organization but not marked delivered after 2 days.
  const undelivered = (await db.execute(sql`select p.name, d.quantity from voucher_distributions d join nearest_card_batches b on b.id = d.batch_id join card_places p on p.id = d.place_id
    where b.distributor_id = ${ownerId} and d.status = 'assigned' and d.created_at < now() - interval '2 days' order by d.created_at limit 5`)).rows as { name: string; quantity: number }[];
  // Professionals she added and invited who haven't registered after 3 days.
  const invited = me ? (await db.execute(sql`select coalesce(nullif(business, ''), name) as name from prospects
    where entered_by = ${me} and status in ('link_sent', 'link_clicked') and coalesce(link_sent_at, created_at) < now() - interval '3 days'
    order by link_sent_at limit 8`)).rows as { name: string | null }[] : [];
  const { tryAnotherWay } = await import("./field-calls");
  const anotherWay = await tryAnotherWay(ownerId, PLACE_OWNER);
  // Her to-call list (2026-11-29): places she saved and nobody has contacted yet — the plan hands them back first.
  const toCall = me ? (await db.execute(sql`select p.name, c.name as city, p.contact as phone from card_places p left join cities c on c.id = p.city_id
    where p.active and not p.open_to_claim and coalesce(p.assigned_to, p.created_by) = ${me}
      and not exists (select 1 from field_touches t where t.place_id = p.id)
      and not exists (select 1 from field_steps st where st.place_id = p.id)
    order by p.created_at limit 30`)).rows as { name: string; city: string | null; phone: string | null }[] : [];
  const adChanges = (await db.execute(sql`select name, platform from ad_drafts where owner_id = ${ownerId} and status = 'changes' order by updated_at limit 3`)).rows as { name: string; platform: string }[];
  const areaCities = (await db.execute(sql`select distinct c.name from area_cities a join cities c on c.id = a.city_id where a.owner_id = ${ownerId} order by c.name`)).rows.map((r) => String((r as { name: string }).name));
  return { votes, soon: soon.filter((x) => new Date(x.at).getTime() < Date.now() + 2 * 86_400_000).slice(0, 4), supply, callbacks, nextLesson, edus, goals, planned, quiet, undelivered, invited, adChanges, areaCities, anotherWay, toCall };
}

/** About 45 minutes a task, at least 4 a day (2026-11-26, owner). */
export const TASK_MINUTES = 45;
export const tasksForHours = (hours: number) => Math.max(4, Math.min(8, Math.ceil((hours * 60) / TASK_MINUTES)));
const TIMES = ["9:00 AM", "9:45 AM", "10:30 AM", "11:15 AM", "1:00 PM", "1:45 PM", "2:30 PM", "3:15 PM"];
const PLATFORMS = ["Facebook & Instagram", "TikTok", "Google"];
const rotate = <T,>(xs: T[], n: number) => (xs.length ? xs.map((_, i) => xs[(i + n) % xs.length]) : xs);

/** One assistant's day. `slot` = this assistant's number on the team, `dayNo` = days since 2026-01-01 (turn-taking). */
export function rulePlan(c: Awaited<ReturnType<typeof context>>, hours: number, slot: number, dayNo: number, boss: string): PlanTask[] {
  const n = tasksForHours(hours);
  const g = c.goals;
  const turn = dayNo * 3 + slot; // assistants never share a day's mix, and each one's mix changes daily
  const open = rotate(c.votes.filter((v) => !v.covered), dayNo + slot);
  const allCities = [...new Set([...c.votes.map((v) => v.city), ...c.areaCities])];
  const cities = rotate(allCities, dayNo + slot * Math.ceil(allCities.length / 2)); // each assistant starts in a different city
  const cardsLeft = c.supply.reduce((a, x) => a + x.left, 0);
  const quiet = rotate(c.quiet, slot * 3); // two assistants don't get the same check-ins

  // 1. Must-dos.
  const must: PlanTask[] = [];
  if (c.callbacks.length) must.push({ title: `Follow up: ${c.callbacks.slice(0, 3).map((x) => x.org).join(", ")}`, why: "Call-backs from your recent reports.", kind: "calls", time: "",
    steps: c.callbacks.slice(0, 3).map((x) => `${x.org} — ${x.next || x.outcome}${x.person ? ` (ask for ${x.person})` : ""}`).concat("Log each call in your report") });
  if (c.soon.length) must.push({ title: `Get ready: ${c.soon.slice(0, 2).map((x) => x.title).join(", ")}`, why: "Drop-offs, meetings or pop-ups in the next 2 days.", kind: "cards", time: "",
    steps: ["Open each one under Organizations & cards (or Pop-ups)", "Call or email to confirm the day, time and who you'll meet", "Have the cards counted and ready", "Log the confirmation"] });
  if (c.undelivered.length) must.push({ title: `Update card deliveries: ${c.undelivered.slice(0, 3).map((x) => x.name).join(", ")}`, why: `${c.undelivered.length} organization${c.undelivered.length > 1 ? "s have" : " has"} cards given but not marked delivered.`, kind: "cards", time: "",
    steps: ["Open each organization under Organizations & cards", "Confirm the cards reached them (call if you're not sure)", "Tap Update delivery and save how many were delivered"] });
  if (c.invited.length) must.push({ title: `Follow up with ${Math.min(5, c.invited.length)} professionals who haven't signed up`, why: `${c.invited.length} professional${c.invited.length > 1 ? "s" : ""} you invited haven't registered yet.`, kind: "pros", time: "",
    steps: [...c.invited.slice(0, 5).map((x) => `Message ${x.name ?? "them"} — answer questions, resend the sign-up link`), "Add a note on each under Professionals"] });
  const another = rotate(c.anotherWay ?? [], slot * 2);
  if (another.length) must.push({ title: `Try another way: ${another.slice(0, 3).map((x) => x.name).join(", ")}`, why: "No one has answered the last 3 calls to these organizations.", kind: "calls", time: "",
    steps: [...another.slice(0, 3).map((x) => `${x.name} — stop by in person, or find the program manager's email and write to them`), "Log each one with Log a call (How: Visit or Email)"] });
  if (c.adChanges.length) must.push({ title: `Fix the ad ${boss} sent back: ${c.adChanges[0].name}`, why: `${boss} asked for changes on ${c.adChanges.length} ad${c.adChanges.length > 1 ? "s" : ""}.`, kind: "ads", time: "",
    steps: ["Open Ads and read the note", "Make the changes", `Send it back to ${boss} for approval`] });

  // 2. The core of the day — organizations & cards, schools, professionals.
  const core: PlanTask[] = [];
  let ci = 0, pi = 0, schoolsAdded = false, quietAdded = false, spotsAdded = false, dropAdded = false;
  const listLeft = [...(c.toCall ?? [])];
  for (let k = 0; core.length < n + 2 && k < 15; k++) {
    const city = cities[ci % Math.max(1, cities.length)] ?? "your area";
    // 0 + 3 organizations & cards · 1 professionals · 2 spots or marketing drop-offs (take turns) · 4 check-ins or colleges
    const step = (k + turn) % 5;
    const spotsFirst = turn % 2 === 0;
    if (step === 2 && !spotsAdded && (spotsFirst || dropAdded)) {
      spotsAdded = true;
      core.push({ title: `Find 2 places students hang out in ${city}`, why: "Spots show where students actually are, so pop-ups and visits only happen where they pay off.", kind: "spots", time: "",
        steps: [`Look for skating rinks, malls, parks, games, youth nights and events in ${city} (Google Maps, Instagram, local event pages, ask organizations you already work with)`, "Write down the busy days and times (or the event's date) and the ages", "Add each one under Spots & events — you scout, you don't approach students", "Note it in your report"] });
    } else if (step === 2 && !dropAdded) {
      dropAdded = true;
      core.push({ title: `Get 3 businesses in ${city} to approve a poster or card drop-off`, why: `A poster or cards at the counter keep bringing in votes after you leave. ${boss} gets an alert with what to bring.`, kind: "marketing", time: "",
        steps: [`Call or stop by boba and coffee shops, laundromats, libraries, barbershops and beauty supply stores in ${city}`, "Ask the manager if we can put up a poster or leave business cards (never high schools)", "Once they say yes, add it under Marketing drop-offs: who said yes, what they'll take and how many, where it goes, and how and when it gets there", "Log every ask in your report, even the no's"] });
    } else if ((step === 0 || step === 3) && listLeft.length) {
      const batch = listLeft.splice(0, 5);
      core.push({ title: `Call ${batch.length} from your to-call list`, why: `You saved these and nobody has called them yet. ${listLeft.length + batch.length} on your list.`, kind: "calls", time: "",
        steps: [...batch.map((x) => `${x.name}${x.city ? ` (${x.city})` : ""}${x.phone ? ` — ${x.phone}` : ""}`), "Tap Log a call on each one, even no answer, and set a call-back day"] });
    } else if (step === 0 || step === 3) {
      const low = (c.toCall?.length ?? 0) < 10;
      if (low) { core.push({ title: `Find youth programs in ${city} and save them to your to-call list`, why: "Your to-call list is running low. Save them now, call them on the next days.", kind: "calls", time: "",
        steps: [`Search Google Maps: "youth program ${city}", "rec center ${city}", "church youth ${city}", "Boys & Girls Club ${city}"`, "Organizations & cards → + Add places to call later (or + Paste a list): name, address, phone", "Save at least 10", "Call the first few today if you have time and log each call"] }); ci++; continue; }
      core.push({ title: `Find and call 5 youth programs in ${city}`, why: cardsLeft ? `${cardsLeft} GRANTED cards left to place. Youth programs get them to students 13+.` : "Youth programs get GRANTED cards to students 13+.", kind: "calls", time: "",
        steps: [`Search Google Maps: "youth program ${city}", "rec center ${city}", "church youth ${city}", "Boys & Girls Club ${city}"`, "Call each one and ask for the program manager or teen director", "Offer GRANTED cards for their teens and book a drop-off", "Add each one under Organizations & cards", "Log every call in your report"] });
      ci++;
    } else if (step === 1 && open[pi]) {
      const v = open[pi++];
      core.push({ title: `Find 3 ${v.category.toLowerCase()} professionals in ${v.city}`, why: `${v.votes} students voted for ${v.category} in ${v.city} and there's no live professional yet.`, kind: "pros", time: "",
        steps: [`Search Instagram and Google for ${v.category.toLowerCase()} in ${v.city}`, "Add each one under Professionals and email the sign-up link", "Log who you reached in your report"] });
    } else if (step === 1) {
      core.push({ title: `Find 3 beauty professionals in ${city}`, why: "Students book where professionals are live.", kind: "pros", time: "",
        steps: [`Search Instagram and Google for nails, lashes, hair and braids in ${city}`, "Add each one under Professionals and email the sign-up link", "Log who you reached in your report"] });
    } else if (step === 4 && !quietAdded && quiet.length && (turn % 2 === 0 || schoolsAdded)) {
      quietAdded = true;
      core.push({ title: `Check in with ${quiet.slice(0, 3).map((x) => x.name).join(", ")}`, why: "No contact with these organizations in over a week.", kind: "calls", time: "",
        steps: [...quiet.slice(0, 3).map((x) => `${x.name}${x.city ? ` (${x.city})` : ""} — ask how the cards are going and if they need more`), "Log each call in your report"] });
    } else if (step === 4 && !schoolsAdded) {
      schoolsAdded = true;
      core.push({ title: `Call 3 college counselors in ${city}`, why: "College and trade school counselors can share Nearest as a student resource.", kind: "schools", time: "",
        steps: [`Find colleges, community colleges and trade schools in ${city} (high schools go through the district — ${boss} handles those)`, "Call the counseling or student services office", "Ask if they'll share Nearest with students and take GRANTED cards", "Add each one under Organizations & cards and log the call"] });
    } else { ci++; }
  }

  // 3. Side jobs — at most two a day, taking turns so each comes up regularly.
  const side: PlanTask[] = [];
  if (!g.popups.met) side.push(g.popups.full
    ? { title: `Confirm the planned pop-ups${c.planned.length ? `: ${c.planned.map((p) => p.name).join(", ")}` : ""}`, why: `${g.popups.done} of ${g.popups.goal} pop-ups confirmed for ${g.month}.`, kind: "popups", time: "", steps: ["Call each host to confirm the date, time and any fee", `Anything that costs money needs ${boss}'s OK first`, "Mark it Confirmed when it's set"] }
    : { title: `Find 1 pop-up for ${g.month}`, why: `${g.popups.done} of ${g.popups.goal} pop-ups set for ${g.month} (all of Nearest).`, kind: "popups", time: "", steps: ["Look for vendor markets this month, or ask an organization you already work with for free space", "Write down the vendor fee, date, address and host", "Add it under Pop-ups"] });
  if (!g.educators.met) side.push(c.edus.length && g.educators.done + g.educators.working >= g.educators.goal
    ? { title: "Follow up with the video educators in progress", why: `${g.educators.done} of ${g.educators.goal} educators done (agreement signed and video uploaded).`, kind: "edu", time: "", steps: ["Open Video educators", "Check who still needs a price, an agreement or their video", "Message each one and log it"] }
    : { title: "Find 1 educator for a training video", why: `${g.educators.done} of ${g.educators.goal} video educators done for all of Nearest.`, kind: "edu", time: "", steps: ["Search Instagram, TikTok and YouTube for step-by-step tutorials", "Reach out using the script on Video educators", "Log them with their price"] });
  const platform = PLATFORMS[turn % PLATFORMS.length];
  side.push({ title: `Prepare a ${platform} ad for ${boss} to approve`, why: "Ads bring students to vote and professionals to sign up.", kind: "ads", time: "",
    steps: [`Open Ads and start a ${platform} draft`, "Pick the city and who it's for (students or professionals)", "Write the headline and text and add the creative link", `Send it to ${boss} for approval — never pay for anything`] });
  side.push({ title: "Google Trends: what people near you search for", why: `Shows ${boss} which services to recruit first.`, kind: "research", time: "",
    steps: ["Open Google Trends, set Texas and the past 90 days", "Compare nails, lashes, braids, hair and barber", "Note the top 3 and the cities searching most", `Add it as a note in your report for ${boss}`] });
  if (c.nextLesson) side.push({ title: `Training: ${c.nextLesson.title}`, why: c.nextLesson.why, kind: "training", time: "", steps: ["Open Training", `Work through ${c.nextLesson.title} and tick each step`] });
  const sides = rotate(side, (dayNo + slot) * 2).slice(0, 2); // two assistants never get the same side jobs on a day

  // Must-dos first (leave room for one side job), then core and side jobs mixed through the day.
  const plan = must.slice(0, Math.max(0, n - 2));
  // Every day has professional recruiting in it (when nothing from the must-dos already covers it).
  const room = n - plan.length - sides.length;
  if (!plan.some((t) => t.kind === "pros") && room > 1 && !core.slice(0, room).some((t) => t.kind === "pros")) {
    const i = core.findIndex((t) => t.kind === "pros");
    if (i > 0) core.splice(1, 0, ...core.splice(i, 1));
  }
  const rest = [...core]; let s = 0;
  while (plan.length < n && (rest.length || s < sides.length)) {
    if (s < sides.length && (plan.length === 2 || plan.length === n - 1 || !rest.length)) plan.push(sides[s++]);
    else if (rest.length) plan.push(rest.shift()!);
    else break;
  }
  return goalFilter(plan.slice(0, n), g).map((t, i) => ({ ...t, time: TIMES[i] ?? "" }));
}

/** Drop tasks the goals say aren't needed (pop-ups this month are set, or the educators are in). */
function goalFilter(plan: PlanTask[], g: Awaited<ReturnType<typeof fieldGoals>>) {
  return plan.filter((t) => !(t.kind === "popups" && g.popups.met) && !(t.kind === "edu" && g.educators.met));
}

/** The AI only rewrites the wording and steps of the rule plan — same jobs, same order, same count. */
async function aiWording(plan: PlanTask[], c: Awaited<ReturnType<typeof context>>, boss: string): Promise<PlanTask[]> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || !plan.length) return plan;
  const { AI_MODEL } = await import("./outreach-ai");
  const system = `You write the daily task list for an outreach assistant at Nearest, a platform where verified students book beauty professionals. She works ${boss}'s area. You get today's tasks already chosen — keep EVERY task, in the SAME order, with the SAME "kind" and "time". Only make the title, why and steps clearer and more specific using the data (real organization names, cities and numbers). Never add, remove or swap tasks. Never contact students directly; anything that costs money needs ${boss}'s OK. Return ONLY a JSON array of exactly ${plan.length} objects: {"title", "why" (one sentence), "steps" (3–5 short steps), "kind", "time"}.`;
  const user = JSON.stringify({ tasks: plan, data: { studentVotes: c.votes.map((v) => ({ city: v.city, service: v.category, votes: v.votes, liveProThere: v.covered })), callBacks: c.callbacks, comingUp: c.soon.map((s) => ({ kind: s.kind, at: s.at, title: s.title })), quietOrganizations: c.quiet, cardsLeft: c.supply.reduce((a, s) => a + s.left, 0) } });
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: 2600, system, messages: [{ role: "user", content: user }] }), signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return plan;
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = j.content?.find((x) => x.type === "text")?.text ?? "";
    const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as PlanTask[];
    if (!Array.isArray(arr) || arr.length !== plan.length) return plan;
    return plan.map((t, i) => {
      const a = arr[i];
      if (!a || typeof a.title !== "string" || !a.title.trim()) return t;
      const steps = (Array.isArray(a.steps) ? a.steps : []).map((x) => String(x).slice(0, 300)).filter(Boolean).slice(0, 6);
      return { ...t, title: a.title.slice(0, 160), why: String(a.why ?? t.why).slice(0, 300), steps: steps.length ? steps : t.steps };
    });
  } catch { return plan; }
}

const DAY0 = Date.UTC(2026, 0, 1);
const dayNumber = (day: string) => Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) - DAY0) / 86_400_000);

/** Build and send the day's plan for each of the owner's assistants. Skips an assistant who already has today's AI tasks unless `force`. */
export async function makePlan(ownerId: string, day = centralToday(), opts: { force?: boolean; actorId?: string } = {}) {
  const s = await planSettings(ownerId);
  // Repeating tasks the owner set ("every weekday") come first.
  const weekday = !["Sat", "Sun"].includes(new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" }));
  let copied = 0;
  if (weekday) {
    const tpl = await db.select().from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.repeat, "weekdays")));
    for (const t of tpl) {
      const has = await db.select({ id: fieldTasks.id }).from(fieldTasks).where(and(eq(fieldTasks.repeatOf, t.id), eq(fieldTasks.dueDate, day))).limit(1);
      if (has.length) continue;
      await db.insert(fieldTasks).values({ ownerId, assistantId: t.assistantId, title: t.title, why: t.why, steps: t.steps, dueDate: day, dueTime: t.dueTime, priority: t.priority, kind: t.kind, source: t.source === "assistant" ? "assistant" : "owner", repeatOf: t.id, createdBy: t.createdBy });
      copied++;
    }
  }
  const owner = await db.query.users.findFirst({ where: (u, { eq: e }) => e(u.id, ownerId), columns: { firstName: true } });
  const boss = owner?.firstName?.trim() || "the owner";
  const team = (await assistantsOf(ownerId)).sort((a, b) => a.id.localeCompare(b.id));
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
  let made = 0; const copies: string[] = [];
  for (const [slot, a] of team.entries()) {
    const exists = await db.select({ id: fieldTasks.id }).from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.dueDate, day), eq(fieldTasks.source, "ai"),
      sql`(${fieldTasks.assistantId} = ${a.id} or ${fieldTasks.assistantId} is null)`)).limit(1);
    if (exists.length && !opts.force) continue;
    const c = await context(ownerId, a);
    const plan = await aiWording(rulePlan(c, s.hours, slot, dayNumber(day), boss), c, boss);
    if (!plan.length) continue;
    await db.insert(fieldTasks).values(plan.map((t) => ({ ownerId, assistantId: a.id, title: t.title, why: t.why, steps: t.steps, dueDate: day, dueTime: t.time || null, kind: t.kind, source: "ai", createdBy: opts.actorId ?? null })));
    made += plan.length;
    const list = plan.map((t) => `• ${t.time ? `${t.time} — ` : ""}${t.title}`).join("\n");
    await tellAssistant(a, `Your plan for ${label} is ready`, `${plan.length + copied} tasks, about ${s.hours} hours:\n${list}`, "/outreach");
    copies.push(`${a.name ?? a.email ?? "Assistant"}:\n${list}`);
  }
  await db.insert(fieldPlanSettings).values({ ownerId, lastPlanDate: day, updatedAt: new Date() }).onConflictDoUpdate({ target: fieldPlanSettings.ownerId, set: { lastPlanDate: day, updatedAt: new Date() } });
  if (copies.length) await tellOwnerTask(ownerId, `Today's field plans were sent (${made + copied} tasks)`, `Nearest AI sent each assistant her own plan for ${label}:\n\n${copies.join("\n\n")}`, "/admin/field/tasks");
  return { made: made + copied, skipped: made === 0 && copied === 0 };
}

/** Cron (every 15 min): each owner with an active assistant gets one plan per weekday at their send hour or later. */
/**
 * One-time reset (2026-11-29, owner: "remove all the tasks you sent out — they don't need to start going out until
 * midnight"): deletes every AI plan task an assistant hasn't finished, clears the "Your plan … is ready" notices,
 * and moves every team's send time to 12:00 AM. Runs once (platform_settings marker), from the cron and the task screens.
 */
const RESET_KEY = "field.plan_reset_2026_11_29";
export async function resetFieldPlansOnce() {
  const done = await db.execute(sql`select 1 from platform_settings where key = ${RESET_KEY} limit 1`);
  if (done.rows.length) return { reset: false };
  const claim = await db.execute(sql`insert into platform_settings (key, value) values (${RESET_KEY}, ${JSON.stringify({ at: new Date().toISOString() })}::jsonb) on conflict do nothing returning key`);
  if (!claim.rows.length) return { reset: false };
  await db.execute(sql`delete from field_task_calls where task_id in (select id from field_tasks where source = 'ai' and status in ('todo', 'work', 'needs', 'back'))`);
  const del = await db.execute(sql`delete from field_tasks where source = 'ai' and status in ('todo', 'work', 'needs', 'back') returning id`);
  await db.execute(sql`delete from notifications where kind = 'field' and (title like 'Your plan for % is ready' or title like 'Today''s field plans were sent%')`);
  await db.execute(sql`update field_plan_settings set hour = 0, last_plan_date = null, updated_at = now()`);
  await logActivity({ actorUserId: null, action: "field.plans_reset", targetType: "field_plan", after: { deletedTasks: del.rows.length, hour: 0 } });
  return { reset: true, deleted: del.rows.length };
}

export async function runFieldPlans() {
  await resetFieldPlansOnce();
  const day = centralToday();
  if (["Sat", "Sun"].includes(centralWeekday())) return { plans: 0 };
  const hour = centralHour();
  const owners = await db.selectDistinct({ id: teamAssistants.ownerId }).from(teamAssistants)
    .innerJoin(adminMembers, and(eq(adminMembers.userId, teamAssistants.ownerId), eq(adminMembers.active, true)))
    .where(eq(teamAssistants.status, "active"));
  let plans = 0;
  for (const o of owners) {
    const s = await planSettings(o.id);
    if (!s.on || hour < s.hour || s.lastPlanDate === day || hour > 17) continue;
    const r = await makePlan(o.id, day);
    if (!r.skipped) plans++;
  }
  return { plans, at: hourLabel(hour) };
}

export async function recentPlanDays(ownerId: string) {
  return db.selectDistinct({ day: fieldTasks.dueDate }).from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.source, "ai"), gte(fieldTasks.dueDate, centralToday()))).orderBy(desc(fieldTasks.dueDate)).limit(5);
}
