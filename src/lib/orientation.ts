import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, teamOrientationAcks } from "@/db";

/**
 * "Start here — how Nearest works" (2026-11-29, owner): what every field team assistant reads first. One section at a
 * time, each ends with "I understand"; Today, Tasks and every other workspace screen stay locked until all are done.
 * Change ORIENTATION_VERSION whenever the text changes in a way they must re-read — everyone confirms again.
 * {boss} = the assistant's owner (first name). {days} = days a student has to verify to keep a card reward.
 * Never put money, revenue, fees or card numbers/codes in here (assistants never see Nearest's money).
 */
export const ORIENTATION_VERSION = "2026-11-29";

export type Section = { id: string; title: string; paras: string[]; list?: string[]; quote?: string };

export const CORE_MESSAGE = "Nearest connects students looking for affordable beauty and self-care services with professionals looking to grow their clientele.";

export const SECTIONS: Section[] = [
  {
    id: "what", title: "What Nearest is", quote: CORE_MESSAGE,
    paras: [
      "That's the message everything is built around.",
      "Nearest is a booking platform, like StyleSeat or Booksy, but built for students. A student finds a nail tech, lash tech, braider, barber or stylist near them, picks a service and a time, and books and pays in the app. The professional gets a new client, and everything (the booking, reminders, messages, the payment) runs through Nearest.",
    ],
  },
  {
    id: "who", title: "Who we serve",
    paras: [
      "Students, 13 and up, verified with their school (younger students need a parent's OK). They want good beauty and self-care at prices that work for them, and some come with a GRANTED card reward.",
      "Professionals who want to grow their clientele. They list their services for free, show their work, and get booked by students near them.",
      "Nearest only works when both are in the same area. A student with no professional nearby can't book, and a professional with no students nearby doesn't get booked. Your work brings the two together in the right places.",
    ],
  },
  {
    id: "votes", title: "Why votes come first",
    paras: [
      "Students vote on Nearest: they tell us the city they live in and the services they want most (nails, lashes, braids, hair, barber and more).",
      "Votes show us exactly where to bring professionals and which ones. We don't recruit everywhere and we don't hand out cards everywhere. We go where students are asking. That way {boss} and the team only spend time and materials where it pays off.",
      "Every task you do should lead back to one of two things: more student votes in our areas, or professionals going live where students already voted.",
    ],
  },
  {
    id: "cards", title: "GRANTED cards",
    paras: [
      "GRANTED cards are printed cards with a scratch-off. A student scratches it, votes, and wins a reward: money off a service ($5 to $40) or a free service.",
      "The reward goes on the student's Nearest account when they sign up. They have {days} days to finish verifying with their school to keep it. Booking can wait. The reward stays on their account until professionals are live in their area.",
      "Cards go to organizations that work with students (youth programs, rec centers, church youth groups, Boys & Girls Clubs, YMCAs) in the areas where we need votes. Every card should turn into a vote, so we place them where the right students are, not everywhere.",
      "One card can bring in friends too. After a student scratches, they get a Share with a friend message to copy and send. Their friends vote and scratch with no card of their own (a few friends per card). When you hand out cards, tell students to share it.",
    ],
  },
  {
    id: "job", title: "Your job",
    paras: ["You find the places and people that get students voting and professionals joining, and you write everything down so {boss} knows exactly what to do next."],
    list: [
      "Organizations & cards: find youth programs, rec centers, churches and clubs in your area and save them to your to-call list. Then call them, set up card drop-offs and meetings, and log every call, even no answer, with a call-back day.",
      "Spots & events: find places students hang out (skating rinks, malls, parks, games, events) and where professionals gather (beauty supply stores, cosmetology schools, expos). Write down when they're busy.",
      "Community placements: get local businesses to say yes to our \"Vote to bring student prices to your city\" poster or counter card. Write down exactly what they'll take, where it goes, who to hand it to and when, so {boss} knows what to bring.",
      "Professionals: find nail techs, lash techs, braiders, barbers and stylists in the cities where students voted, and send them the sign-up link.",
      "Side jobs when your plan has them: pop-ups, ads for {boss} to approve, video educators, Google Trends research and training.",
    ],
  },
  {
    id: "tocall", title: "Your to-call list",
    paras: [
      "You don't have to call a place the moment you find it. Your to-call list is where you save places now and work them later.",
      "Say you search the web for every Boys & Girls Club in your area. Go to Organizations & cards and use + Add places to call later for each one: the name, address, phone and website if you have it. The form stays open, so you can add the next one right away. Got a long list? + Paste a list takes up to 50 at a time, one per line: Name | Street | City | ZIP | Phone. Duplicates and places outside your area are skipped and listed for you.",
      "Everything you saved waits under To call until you log the first call. Your daily plan hands them back a few at a time (\"Call 5 from your to-call list\"), and when the list runs low it asks you to find and save more.",
      "When you call one, tap Log a call on it, even if no one answered, and pick a call-back day if you need to try again. That moves it out of To call and shows its result for everyone on the team.",
    ],
  },
  {
    id: "spots", title: "Spots, events and drop-offs",
    paras: [
      "Spots & events is for places people gather that you wouldn't call like an organization: the skating rink on Friday nights, a mall food court, a school game, a back-to-school event, a beauty supply store. Write down who's there (students or professionals), the busy days and times (or the event's date), and the ages. {boss} uses the votes near each spot to decide where a pop-up or visit is worth it. You scout and write it down. You don't approach students there.",
      "Community placements (\"Vote to bring student prices to your city\") is for local businesses that let us put up a poster or counter card — no set time frame, it stays up until they ask us to take it down: donut and coffee shops, restaurants, laundromats, beauty supply stores, barbershops, sneaker and clothing stores, apartment offices, rec centers. Ask the manager. Save every business you ask — Prospect, Contacted, Follow-up required (with a day), Declined (with why) or Approved. For a yes, write down who said yes, what they'll take, where it goes, and how it gets there.",
      "{boss} gets an alert the moment you save a yes, with what to bring. Every location gets its own QR code and location number: students scan it, vote, and get a GRANTED discount when they make their account — nothing to type. When it goes up, tap Mark installed. If the business ever asks us to take it down, add that day on the placement — a take-down task is made for it.",
    ],
  },
  {
    id: "day", title: "How your day works",
    paras: [
      "Every weekday your checklist is waiting on Today (it goes out at midnight) and it fills your hours of work. Work it top to bottom: your call-backs first, then the vote work (your to-call list, new organizations, drop-offs, spots), then professionals where a city still has open spots, one side job and your report last. Each task says how many calls or places and about how long it takes. Each day covers 3 cities in your part of the area.",
      "Tap Start working on it, do the task, then mark it complete with a short report of every call, email, text or visit. {boss} approves it or sends it back with a note. If you need {boss} for something, use Send to {boss}.",
      "Call-back days and restock days turn into tasks on that day by themselves. Your time only counts while you're saving real work: calls, organizations, spots, drop-offs, reports and training.",
    ],
  },
  {
    id: "rules", title: "The rules",
    paras: ["These protect students, the businesses we work with, and Nearest."],
    list: [
      "Never contact students directly, especially anyone under 18. At spots and events you scout and write it down; you don't approach students.",
      "No posters or cards at high schools. Those go through the school district, and {boss} handles that. Colleges need the campus's approval before anything goes on their boards.",
      "Always get permission first. Nothing goes on poles, walls, cars or windows without the business saying yes.",
      "Nothing that costs money without {boss}'s OK: no vendor fees, no paid ads, no printing.",
      "Never promise clients, bookings or income to anyone.",
      "Say \"platform\", never \"marketplace\".",
    ],
  },
];

export const fill = (t: string, boss: string, days: number) => t.replace(/\{boss\}/g, boss).replace(/\{days\}/g, String(days));

/** Section ids this user confirmed for the current version. */
export async function ackedSections(userId: string) {
  const rows = await db.select({ section: teamOrientationAcks.section, at: teamOrientationAcks.at }).from(teamOrientationAcks)
    .where(and(eq(teamOrientationAcks.userId, userId), eq(teamOrientationAcks.version, ORIENTATION_VERSION)));
  return new Map(rows.map((r) => [r.section, r.at]));
}

export async function orientationDone(userId: string) {
  const done = await ackedSections(userId);
  return SECTIONS.every((s) => done.has(s.id));
}

/** Progress for the owner's team page: how many sections each assistant finished and when they finished all. */
export async function orientationProgress(userIds: string[]) {
  if (!userIds.length) return new Map<string, { done: number; finishedAt: Date | null }>();
  const rows = await db.select().from(teamOrientationAcks).where(and(inArray(teamOrientationAcks.userId, userIds), eq(teamOrientationAcks.version, ORIENTATION_VERSION)));
  const out = new Map<string, { done: number; finishedAt: Date | null }>();
  for (const id of userIds) {
    const mine = rows.filter((r) => r.userId === id && SECTIONS.some((s) => s.id === r.section));
    const all = mine.length >= SECTIONS.length;
    out.set(id, { done: mine.length, finishedAt: all ? new Date(Math.max(...mine.map((r) => r.at.getTime()))) : null });
  }
  return out;
}
