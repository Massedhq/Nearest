import "server-only";
import { logActivity } from "@/lib/log";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, fieldTasks, fieldPlanSettings, teamAssistants, adminMembers, fieldTraining, educators } from "@/db";
import { recruitNext, upcoming, cardSupply, PLACE_OWNER } from "./field";
import { LESSONS } from "./training";
import { fieldGoals } from "./field-goals";
import { assistantsOf, centralToday, centralHour, centralWeekday, planSettings, tellAssistant, tellOwnerTask, hourLabel } from "./field-tasks";

/**
 * Daily plan (rebuilt 2026-11-30, owner: "4 hours of work need to be 4 hours of work … multiple cities … votes first …
 * when a city is complete for a category, that task is no longer needed"). A CHECKLIST, not a timetable:
 *   - Every assistant gets the SAME jobs in the SAME order; only the place changes. The owner's area cities are split
 *     between her assistants (by county, then name), so each works her own part of the region.
 *   - Each day covers 3 of HER cities (they change daily) — never one city all day.
 *   - Votes come first: to-call list → find and save organizations → poster/card drop-offs → places students hang out.
 *     Professional recruiting is in every day, but only for city + service categories that still have open spots
 *     (categoryCap: 5, or 10 after a second opening). A full category drops out; a city with every category full drops out.
 *   - Every task has a real amount of work (how many calls, places, businesses) and minutes; tasks are added until the
 *     minutes add up to the owner's hours of work. The day ends with "Finish today's report".
 *   - Must-dos (her call-backs, things coming up, cards not marked delivered, invited professionals, ads sent back)
 *     come first. One side job a day, the SAME for both assistants (pop-ups, educators, an ad, Google Trends, training).
 * With ANTHROPIC_API_KEY the AI only rewrites the wording and steps of that same list (same jobs, numbers, cities, order).
 * The owner's repeating tasks are copied first. Each assistant is told her own plan; the owner gets one copy of all.
 */
type PlanTask = { title: string; why: string; steps: string[]; kind: string; time: string; minutes: number };
type Assistant = { id: string; userId: string | null; name: string | null; email: string | null };
type ProTarget = { city: string; category: string; open: number; taken: number; votes: number };

/** The owner's area cities, one per name (duplicate city records share one), with a county for splitting. */
async function areaCityList(ownerId: string) {
  const rows = (await db.execute(sql`select lower(c.name) as key, min(c.name) as name, min(coalesce(k.name, '')) as county
    from cities c left join city_counties cc on cc.city_id = c.id left join counties k on k.id = cc.county_id
    where c.id in (select city_id from area_cities where owner_id = ${ownerId} union select city_id from area_zips where owner_id = ${ownerId})
    group by lower(c.name) order by min(coalesce(k.name, '')), min(c.name)`)).rows as { key: string; name: string; county: string }[];
  return rows;
}

/** Her part of the region: the owner's cities split into one stretch per assistant (county by county). */
export function myCities<T>(all: T[], slot: number, team: number) {
  if (team <= 1 || all.length < team) return all;
  return all.filter((_, i) => Math.floor((i * team) / all.length) === slot);
}

/** City + category spots still open for professionals in these cities (full ones left out). */
async function proTargets(cityKeys: string[], votes: { city: string; category: string; votes: number }[]): Promise<ProTarget[]> {
  if (!cityKeys.length) return [];
  const { dfwTargets, } = await import("./recruit-targets");
  const { slotLimits } = await import("./slots");
  const [t, limits, openings] = await Promise.all([dfwTargets(), slotLimits(),
    db.execute(sql`select lower(c.name) as city, o.category_id as cat from slot_openings o join cities c on c.id = o.city_id`)]);
  const second = new Set((openings.rows as { city: string; cat: number }[]).map((r) => `${r.city}|${r.cat}`));
  const want = new Set(cityKeys);
  const vote = new Map(votes.map((v) => [`${v.city.toLowerCase()}|${v.category}`, v.votes]));
  const out: ProTarget[] = [];
  const seen = new Set<string>();
  for (const c of t.cities) {
    const key = c.name.toLowerCase();
    if (!want.has(key) || seen.has(key)) continue;
    seen.add(key);
    for (const k of c.cats) {
      const cap = second.has(`${key}|${k.id}`) ? limits.cap : limits.firstIn;
      const open = Math.max(0, cap - k.taken);
      if (open > 0) out.push({ city: c.name, category: k.name, open, taken: k.taken, votes: vote.get(`${key}|${k.name}`) ?? 0 });
    }
  }
  return out;
}

async function context(ownerId: string, a: Assistant, slot = 0, team = 1) {
  const me = a.userId;
  const [votes, soon, supply, goals] = await Promise.all([recruitNext(ownerId, 400), upcoming(ownerId), cardSupply(ownerId), fieldGoals()]);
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
    order by coalesce((select max(t.at) from field_touches t where t.place_id = p.id), p.created_at) limit 8`)).rows as { name: string; city: string | null }[];
  const undelivered = (await db.execute(sql`select p.name, d.quantity from voucher_distributions d join nearest_card_batches b on b.id = d.batch_id join card_places p on p.id = d.place_id
    where b.distributor_id = ${ownerId} and d.status = 'assigned' and d.created_at < now() - interval '2 days' order by d.created_at limit 5`)).rows as { name: string; quantity: number }[];
  const invited = me ? (await db.execute(sql`select coalesce(nullif(business, ''), name) as name from prospects
    where entered_by = ${me} and status in ('link_sent', 'link_clicked') and coalesce(link_sent_at, created_at) < now() - interval '3 days'
    order by link_sent_at limit 8`)).rows as { name: string | null }[] : [];
  const { tryAnotherWay } = await import("./field-calls");
  const anotherWay = await tryAnotherWay(ownerId, PLACE_OWNER);
  // Her to-call list: places she saved and nobody has contacted yet.
  const toCall = me ? (await db.execute(sql`select p.name, c.name as city, p.contact as phone from card_places p left join cities c on c.id = p.city_id
    where p.active and not p.open_to_claim and coalesce(p.assigned_to, p.created_by) = ${me}
      and not exists (select 1 from field_touches t where t.place_id = p.id)
      and not exists (select 1 from field_steps st where st.place_id = p.id)
    order by p.created_at limit 40`)).rows as { name: string; city: string | null; phone: string | null }[] : [];
  const adChanges = (await db.execute(sql`select name, platform from ad_drafts where owner_id = ${ownerId} and status = 'changes' order by updated_at limit 3`)).rows as { name: string; platform: string }[];
  // Her part of the region, busiest (most student votes) first.
  const area = await areaCityList(ownerId);
  const mine = myCities(area, slot, team);
  const cityVotes = new Map<string, number>();
  for (const v of votes) cityVotes.set(v.city.toLowerCase(), (cityVotes.get(v.city.toLowerCase()) ?? 0) + v.votes);
  const myCityNames = [...mine].sort((x, y) => (cityVotes.get(y.key) ?? 0) - (cityVotes.get(x.key) ?? 0) || x.name.localeCompare(y.name)).map((c) => c.name);
  const pros = await proTargets(mine.map((c) => c.key), votes);
  return { votes, soon: soon.filter((x) => new Date(x.at).getTime() < Date.now() + 2 * 86_400_000).slice(0, 4), supply, callbacks, nextLesson, edus, goals, planned, quiet,
    undelivered, invited, adChanges, anotherWay, toCall, myCities: myCityNames, pros, areaCities: area.map((c) => c.name) };
}

/** Kept for older callers: about how many tasks a day of this many hours holds. */
export const TASK_MINUTES = 40;
export const tasksForHours = (hours: number) => Math.max(4, Math.ceil((hours * 60) / TASK_MINUTES));
const PLATFORMS = ["Facebook & Instagram", "TikTok", "Google"];
const rotate = <T,>(xs: T[], n: number) => (xs.length ? xs.map((_, i) => xs[(((i + n) % xs.length) + xs.length) % xs.length]) : xs);
const REPORT_MIN = 15;

/**
 * One assistant's checklist. `slot` = her place on the team (only her must-dos and cities differ from the other
 * assistant's), `dayNo` = days since 2026-01-01 (cities and the side job change each day).
 */
export function rulePlan(c: Awaited<ReturnType<typeof context>>, hours: number, _slot: number, dayNo: number, boss: string): PlanTask[] {
  const budget = Math.max(60, hours * 60);
  const g = c.goals;
  const pool = c.myCities?.length ? c.myCities : (c.areaCities ?? []);
  const day = rotate(pool, dayNo * 3).slice(0, Math.min(3, pool.length));
  const cities = day.length ? day : ["your area"];
  const at = (i: number) => cities[i % cities.length];
  const cardsLeft = (c.supply ?? []).reduce((a, x) => a + x.left, 0);

  // 1. Her must-dos.
  const must: PlanTask[] = [];
  if (c.callbacks.length) must.push({ title: `Call back: ${c.callbacks.slice(0, 4).map((x) => x.org).join(", ")}`, why: "Call-backs from your recent reports.", kind: "calls", time: "", minutes: 6 * Math.min(4, c.callbacks.length),
    steps: c.callbacks.slice(0, 4).map((x) => `${x.org} — ${x.next || x.outcome}${x.person ? ` (ask for ${x.person})` : ""}`).concat("Tap Log a call on each one, even no answer, and set the next call-back day") });
  if (c.soon.length) must.push({ title: `Confirm ${c.soon.length}: ${c.soon.slice(0, 3).map((x) => x.title).join(", ")}`, why: "Drop-offs, meetings or pop-ups in the next 2 days.", kind: "cards", time: "", minutes: 5 * c.soon.length + 5,
    steps: ["Open each one under Organizations & cards (or Pop-ups)", "Call or email to confirm the day, time and who you'll meet", "Have the cards counted and ready", "Log the confirmation"] });
  if (c.undelivered.length) must.push({ title: `Confirm card deliveries at ${c.undelivered.slice(0, 4).map((x) => x.name).join(", ")}`, why: `Cards were given but never marked delivered.`, kind: "cards", time: "", minutes: 5 * Math.min(4, c.undelivered.length),
    steps: ["Open each organization under Organizations & cards", "Call to confirm the cards reached them", "Tap Update delivery and save how many were delivered"] });
  const another = c.anotherWay ?? [];
  if (another.length) must.push({ title: `Try another way: ${another.slice(0, 3).map((x) => x.name).join(", ")}`, why: "No one answered the last 3 calls to these organizations.", kind: "calls", time: "", minutes: 10 * Math.min(3, another.length),
    steps: [...another.slice(0, 3).map((x) => `${x.name} — find the program manager's email and write, or plan a stop-by`), "Log each one with Log a call (How: Visit or Email)"] });
  if (c.invited.length) must.push({ title: `Follow up with ${Math.min(5, c.invited.length)} professionals who haven't signed up`, why: `${c.invited.length} professional${c.invited.length > 1 ? "s" : ""} you invited haven't registered yet.`, kind: "pros", time: "", minutes: 5 * Math.min(5, c.invited.length),
    steps: [...c.invited.slice(0, 5).map((x) => `Message ${x.name ?? "them"} — answer questions, resend the sign-up link`), "Add a note on each under Professionals"] });
  if (c.adChanges.length) must.push({ title: `Fix the ad ${boss} sent back: ${c.adChanges[0].name}`, why: `${boss} asked for changes.`, kind: "ads", time: "", minutes: 20,
    steps: ["Open Ads and read the note", "Make the changes", `Send it back to ${boss} for approval`] });

  // 2. The shared day — the same jobs for every assistant, in her own cities. Votes first, then professionals.
  // Tasks are sized to what they really take (about 15 minutes each, owner 2026-11-30) — a 4-hour day is ~14–16 tasks.
  const list = [...(c.toCall ?? [])];
  const quiet = [...(c.quiet ?? [])];
  const pros = [...(c.pros ?? [])].sort((a, b) => b.votes - a.votes || Number(cities.includes(b.city)) - Number(cities.includes(a.city)) || b.open - a.open);
  const n = { calls: 0, finds: 0, saves: 0, drops: 0, spots: 0, checkins: 0, schools: 0 };
  const f = Math.max(1, Math.ceil(hours / 4)); // longer days get more of each job
  const jobs: (() => PlanTask | null)[] = [
    // a. Call the places she saved (oldest first), 4 at a time.
    () => {
      if (n.calls >= 4 * f) return null;
      n.calls++;
      if (list.length) {
        const batch = list.splice(0, 4);
        return { title: `Call ${batch.length} organization${batch.length > 1 ? "s" : ""} from your to-call list`, why: `You saved these and nobody has called them yet. Every yes is a place to leave GRANTED cards${cardsLeft ? ` (${cardsLeft} left)` : ""}.`, kind: "calls", time: "", minutes: 15,
          steps: [...batch.map((x) => `${x.name}${x.city ? ` (${x.city})` : ""}${x.phone ? ` — ${x.phone}` : ""}`), "Ask for the program manager or teen director, offer GRANTED cards and book a drop-off", "Tap Log a call on each one, even no answer, and set a call-back day"] };
      }
      const city = at(n.finds++);
      return { title: `Find and call 3 youth programs in ${city}`, why: `Youth programs get GRANTED cards to students 13+${cardsLeft ? ` (${cardsLeft} cards left)` : ""}.`, kind: "calls", time: "", minutes: 15,
        steps: [`Search Google Maps: "youth program ${city}", "rec center ${city}", "church youth ${city}", "Boys & Girls Club ${city}"`, "Call each one and ask for the program manager or teen director", "Offer GRANTED cards and book a drop-off", "Add each one under Organizations & cards and log every call"] };
    },
    // b. Fill the to-call list for the next days.
    () => {
      if (n.saves >= 2 * f) return null;
      const city = at(n.saves++);
      return { title: `Find and save 6 organizations in ${city} to your to-call list`, why: "Youth programs, rec centers, churches and nonprofits that serve students — the calls for the next days.", kind: "calls", time: "", minutes: 15,
        steps: [`Search Google Maps and Google: youth programs, rec centers, church youth groups, Boys & Girls Clubs, YMCAs, nonprofits and libraries in ${city}`, "Skip anything already in Organizations & cards", "Organizations & cards → + Add places to call later (or + Paste a list): name, address, phone", "Save at least 6"] };
    },
    // c. Posters and cards at businesses where students go.
    () => {
      if (n.drops >= 3 * f) return null;
      const city = at(1 + n.drops++);
      return { title: `Ask 2 businesses in ${city} to approve a poster or card drop-off`, why: `A poster or cards at the counter keep bringing in votes after you leave. ${boss} gets an alert with what to bring.`, kind: "marketing", time: "", minutes: 15,
        steps: [`Call boba and coffee shops, laundromats, libraries, barbershops, beauty supply stores or gyms in ${city}`, "Ask the manager if we can put up a poster or leave cards (never high schools)", "Each business → Community placements: a yes is Approved (who said yes, what they'll take, where it goes, how and when); a maybe is Follow-up required with a day; a no is Declined with why", "No set time frame — it stays up until the business asks us to take it down"] };
    },
    // d. Where students hang out.
    () => {
      if (n.spots >= 2 * f) return null;
      const city = at(2 + n.spots++);
      return { title: `Find 2 places students hang out in ${city}`, why: "Spots show where students actually are, so pop-ups and visits pay off.", kind: "spots", time: "", minutes: 15,
        steps: [`Look for skating rinks, malls, parks, games, youth nights and events in ${city} (Google Maps, Instagram, local event pages)`, "Write down the busy days and times (or the event date) and the ages", "Add each one under Spots & events — you scout, you don't approach students"] };
    },
    // e. Professionals — only where spots are still open.
    () => {
      const t = pros.shift();
      if (!t) return null;
      const k = Math.min(2, t.open);
      return { title: `Find ${k} ${t.category.toLowerCase()} professional${k > 1 ? "s" : ""} in ${t.city}`, why: `${t.open} ${t.category} spot${t.open > 1 ? "s" : ""} still open in ${t.city}${t.votes ? ` and ${t.votes} student${t.votes > 1 ? "s" : ""} voted for it` : ""}. When the spots fill, this stops.`, kind: "pros", time: "", minutes: 15,
        steps: [`Search Instagram, TikTok and Google for ${t.category.toLowerCase()} in ${t.city}`, "Check they work in or near the city and have recent work posted", "Add each one under Professionals and email the sign-up link", "Log who you reached"] };
    },
    // f. Check-ins, or college and trade school counselors.
    () => {
      if (!n.checkins && quiet.length >= 2) {
        n.checkins++;
        const q = quiet.splice(0, 3);
        return { title: `Check in with ${q.length} organizations you haven't talked to in a week`, why: "Keep the cards moving: ask how they're going and if they need more.", kind: "calls", time: "", minutes: 15,
          steps: [...q.map((x) => `${x.name}${x.city ? ` (${x.city})` : ""}`), "Log each call; set a call-back day if needed"] };
      }
      if (n.schools >= f) return null;
      n.schools++;
      const city = at(0);
      return { title: `Call 2 college or trade school counselors near ${city}`, why: "Counselors can share Nearest as a student resource and take GRANTED cards.", kind: "schools", time: "", minutes: 15,
        steps: [`Find colleges, community colleges and trade schools in or near ${city} (high schools go through the district — ${boss} handles those)`, "Call the counseling or student services office", "Ask if they'll share Nearest with students and take GRANTED cards", "Add each one under Organizations & cards and log the call"] };
    },
  ];

  // 3. One side job a day — the same one for every assistant.
  const side: PlanTask[] = [];
  if (!g.popups.met) side.push(g.popups.full
    ? { title: `Confirm the planned pop-ups${c.planned.length ? `: ${c.planned.map((p) => p.name).join(", ")}` : ""}`, why: `${g.popups.done} of ${g.popups.goal} pop-ups confirmed for ${g.month}.`, kind: "popups", time: "", minutes: 20, steps: ["Call each host to confirm the date, time and any fee", `Anything that costs money needs ${boss}'s OK first`, "Mark it Confirmed when it's set"] }
    : { title: `Find 1 pop-up for ${g.month} in ${at(0)} or ${at(1)}`, why: `${g.popups.done} of ${g.popups.goal} pop-ups set for ${g.month} (all of Nearest).`, kind: "popups", time: "", minutes: 20, steps: ["Look for vendor markets this month, or ask an organization you already work with for free space", "Write down the vendor fee, date, address and host", "Add it under Pop-ups"] });
  if (!g.educators.met) side.push(c.edus.length && g.educators.done + g.educators.working >= g.educators.goal
    ? { title: "Follow up with the video educators in progress", why: `${g.educators.done} of ${g.educators.goal} educators done.`, kind: "edu", time: "", minutes: 20, steps: ["Open Video educators", "Check who still needs a price, an agreement or their video", "Message each one and log it"] }
    : { title: "Find 2 educators for training videos", why: `${g.educators.done} of ${g.educators.goal} video educators done for all of Nearest.`, kind: "edu", time: "", minutes: 20, steps: ["Search Instagram, TikTok and YouTube for step-by-step tutorials", "Reach out using the script on Video educators", "Log them with their price"] });
  side.push({ title: `Prepare a ${PLATFORMS[dayNo % PLATFORMS.length]} ad for ${at(0)} for ${boss} to approve`, why: "Ads bring students to vote and professionals to sign up.", kind: "ads", time: "", minutes: 20,
    steps: [`Open Ads and start a ${PLATFORMS[dayNo % PLATFORMS.length]} draft`, `Set the city (${at(0)}) and who it's for (students or professionals)`, "Write the headline and text and add the creative link", `Send it to ${boss} for approval — never pay for anything`] });
  side.push({ title: `Google Trends: beauty searches around ${at(0)}`, why: `Shows ${boss} which services to recruit first.`, kind: "research", time: "", minutes: 20,
    steps: ["Open Google Trends, set Texas and the past 90 days", "Compare nails, lashes, braids, hair and barber", "Note the top 3 and the cities searching most", `Add it as a note in your report for ${boss}`] });
  if (c.nextLesson) side.push({ title: `Training: ${c.nextLesson.title}`, why: c.nextLesson.why, kind: "training", time: "", minutes: 20, steps: ["Open Training", `Work through ${c.nextLesson.title} and tick each step`] });
  const sideJob = side.length ? side[dayNo % side.length] : null;

  // Build: must-dos, then the shared jobs in order (round after round) until the hours are full, the side job in the
  // middle, and the report last.
  const plan: PlanTask[] = [];
  let used = 0;
  const add = (t: PlanTask | null) => { if (t && used + t.minutes <= budget - REPORT_MIN + 5) { plan.push(t); used += t.minutes; return true; } return false; };
  for (const t of must) add(t);
  let sideAdded = !sideJob;
  for (let round = 0; round < 8 && used < budget - REPORT_MIN - 10; round++) {
    for (const job of jobs) {
      if (used >= budget - REPORT_MIN - 10) break;
      if (!sideAdded && used >= (budget - REPORT_MIN) / 2) sideAdded = add(sideJob) || true;
      add(job());
    }
  }
  if (!sideAdded) add(sideJob);
  plan.push({ title: "Finish today's report", why: `${boss} reads it tomorrow morning — every call and visit counts, even the no's.`, kind: "general", time: "", minutes: REPORT_MIN,
    steps: ["Make sure every call has Log a call with how it went", "Set a call-back day on everyone you need to reach again", "Mark each task Done with a short summary"] });
  return goalFilter(plan, g);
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
  const system = `You write the daily task list for an outreach assistant at Nearest, a platform where verified students book beauty professionals. She works ${boss}'s area. You get today's checklist already chosen — keep EVERY task, in the SAME order, with the SAME "kind", "time" and "minutes", and keep every number, city and organization name in the titles. Only make the why and steps clearer and more specific using the data. Never add, remove or swap tasks, and never change how much work a task is. Never contact students directly; anything that costs money needs ${boss}'s OK. Return ONLY a JSON array of exactly ${plan.length} objects: {"title", "why" (one sentence), "steps" (3–5 short steps), "kind", "time"}.`;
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
      return { ...t, title: t.title, why: String(a.why ?? t.why).slice(0, 300), steps: steps.length ? steps : t.steps };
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
  let made = 0; let told = 0; const copies: string[] = [];
  const line = (t: { time?: string | null; title: string; minutes?: number | null }) => `☐ ${t.time ? `${t.time} — ` : ""}${t.title}${t.minutes ? ` (about ${t.minutes} min)` : ""}`;
  for (const [slot, a] of team.entries()) {
    const who = a.name ?? a.email ?? "Assistant";
    // Each assistant is handled on her own (2026-11-30 fix): a cron run that stopped part way — or two runs at once —
    // used to leave an assistant with tasks but no "Your plan is ready" notice, and left her off the owner's copy.
    const ref = `plan:${day}:${a.id}`;
    const toldAlready = a.userId ? (await db.execute(sql`select 1 from notifications where user_id = ${a.userId} and kind = 'field'
      and (ref_id = ${ref} or (title = ${`Your plan for ${label} is ready`} and created_at > now() - interval '24 hours')) limit 1`)).rows.length > 0 : false;
    const have = await db.select({ title: fieldTasks.title, time: fieldTasks.dueTime, minutes: fieldTasks.minutes }).from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.dueDate, day), eq(fieldTasks.source, "ai"),
      sql`(${fieldTasks.assistantId} = ${a.id} or ${fieldTasks.assistantId} is null)`)).orderBy(sql`${fieldTasks.seq} asc nulls last`, fieldTasks.dueTime, fieldTasks.createdAt);
    if (toldAlready && !opts.force) { if (have.length) copies.push(`${who} (sent earlier):\n${have.map(line).join("\n")}`); continue; }
    // Owner's rule (2026-12-02): no new list while her last daily plan isn't finished. Only daily-plan tasks count
    // (source "ai"); call-backs and take-down tasks come from her own work and never hold a plan back. A task sent to the
    // owner for help ("needs") is still unfinished. "Make the plan now" (force) skips this.
    if (!have.length && !opts.force) {
      const left = await db.select({ title: fieldTasks.title, due: fieldTasks.dueDate }).from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.assistantId, a.id),
        eq(fieldTasks.source, "ai"), sql`${fieldTasks.dueDate} < ${day}`, sql`${fieldTasks.status} in ('todo', 'work', 'needs', 'back')`)).orderBy(fieldTasks.dueDate, sql`${fieldTasks.seq} asc nulls last`);
      if (left.length) {
        const since = new Date(`${left[0].due}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
        const leftList = left.map((t) => `☐ ${t.title}`).join("\n");
        await tellAssistant(a, `Finish your list from ${since} first`, `No new list today — you still have ${left.length} task${left.length === 1 ? "" : "s"} left from your last plan. Finish ${left.length === 1 ? "it" : "them"} and your next list comes at the next send time:\n${leftList}`, "/outreach", ref);
        told++;
        copies.push(`${who}: no new list — still finishing ${since}'s list, ${left.length} task${left.length === 1 ? "" : "s"} left:\n${leftList}`);
        continue;
      }
    }
    let list: string; let count: number;
    if (have.length && !opts.force) {
      // Her tasks were made but she was never told — tell her now.
      list = have.map(line).join("\n"); count = have.length;
    } else {
      const c = await context(ownerId, a, slot, team.length);
      const plan = await aiWording(rulePlan(c, s.hours, slot, dayNumber(day), boss), c, boss);
      if (!plan.length) { copies.push(`${who}: no plan today — nothing to plan.`); continue; }
      await db.insert(fieldTasks).values(plan.map((t, i) => ({ ownerId, assistantId: a.id, title: t.title, why: t.why, steps: t.steps, dueDate: day, dueTime: t.time || null, minutes: t.minutes, seq: i + 1, kind: t.kind, source: "ai", createdBy: opts.actorId ?? null })));
      made += plan.length;
      list = plan.map(line).join("\n"); count = plan.length;
    }
    await tellAssistant(a, `Your plan for ${label} is ready`, `${count + copied} tasks, about ${s.hours} hours:\n${list}`, "/outreach", ref);
    told++;
    copies.push(`${who}:\n${list}`);
  }
  await db.insert(fieldPlanSettings).values({ ownerId, lastPlanDate: day, updatedAt: new Date() }).onConflictDoUpdate({ target: fieldPlanSettings.ownerId, set: { lastPlanDate: day, updatedAt: new Date() } });
  // The owner's copy lists EVERY assistant on the team — only sent when someone was told in this run.
  if (told) await tellOwnerTask(ownerId, `Today's field plans were sent`, `Nearest AI sent each assistant her own plan for ${label}:\n\n${copies.join("\n\n")}`, "/admin/field/tasks");
  return { made: made + copied, told, skipped: made === 0 && copied === 0 && told === 0 };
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
    // Not gated on lastPlanDate any more: makePlan is safe to repeat (each assistant is planned and told once a day),
    // so a run that stopped part way is finished by the next one.
    if (!s.on || hour < s.hour || hour > 17) continue;
    // One run per owner at a time (two cron runs overlapping planned the same team twice).
    const lockKey = `field.plan_lock.${o.id}`;
    const lock = await db.execute(sql`insert into platform_settings (key, value) values (${lockKey}, ${JSON.stringify({ at: Date.now() })}::jsonb)
      on conflict (key) do update set value = excluded.value where (platform_settings.value->>'at')::bigint < ${Date.now() - 10 * 60_000} returning key`);
    if (!lock.rows.length) continue;
    try {
      const r = await makePlan(o.id, day);
      if (!r.skipped) plans++;
    } finally {
      await db.execute(sql`delete from platform_settings where key = ${lockKey}`);
    }
  }
  return { plans, at: hourLabel(hour) };
}

export async function recentPlanDays(ownerId: string) {
  return db.selectDistinct({ day: fieldTasks.dueDate }).from(fieldTasks).where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.source, "ai"), gte(fieldTasks.dueDate, centralToday()))).orderBy(desc(fieldTasks.dueDate)).limit(5);
}

/**
 * The owner finished one of an assistant's tasks (2026-11-30): give her 3 or 4 more tasks for that day so her hours stay
 * full. Same jobs as her plan (her cities, votes first), never a task she already has that day, added before her report.
 */
export async function topUpAfterOwner(ownerId: string, assistantId: string, day = centralToday(), count = 4) {
  const team = (await assistantsOf(ownerId)).sort((a, b) => a.id.localeCompare(b.id));
  const slot = team.findIndex((a) => a.id === assistantId);
  if (slot < 0) return 0;
  const a = team[slot];
  const s = await planSettings(ownerId);
  const owner = await db.query.users.findFirst({ where: (u, { eq: e }) => e(u.id, ownerId), columns: { firstName: true } });
  const boss = owner?.firstName?.trim() || "the owner";
  const have = await db.select({ id: fieldTasks.id, title: fieldTasks.title, seq: fieldTasks.seq }).from(fieldTasks)
    .where(and(eq(fieldTasks.ownerId, ownerId), eq(fieldTasks.dueDate, day), eq(fieldTasks.assistantId, assistantId)));
  const titles = new Set(have.map((t) => t.title));
  const c = await context(ownerId, a, slot, team.length);
  const MUST = /^(Call back|Confirm|Try another way|Follow up with|Fix the ad|Finish today's report)/;
  const extra: PlanTask[] = [];
  // Plans for the next days give fresh cities and jobs; take the first ones she doesn't have.
  for (let k = 1; k <= 5 && extra.length < count; k++) {
    for (const t of rulePlan(c, s.hours, slot, dayNumber(day) + k, boss)) {
      if (extra.length >= count) break;
      if (MUST.test(t.title) || titles.has(t.title)) continue;
      titles.add(t.title); extra.push(t);
    }
  }
  if (!extra.length) return 0;
  const report = have.find((t) => t.title === "Finish today's report");
  const top = Math.max(0, ...have.filter((t) => t !== report).map((t) => t.seq ?? 0));
  await db.insert(fieldTasks).values(extra.map((t, i) => ({ ownerId, assistantId, title: t.title, why: t.why, steps: t.steps, dueDate: day, minutes: t.minutes, seq: top + 1 + i, kind: t.kind, source: "ai", createdBy: ownerId })));
  if (report) await db.update(fieldTasks).set({ seq: top + extra.length + 1 }).where(eq(fieldTasks.id, report.id));
  return extra.length;
}
