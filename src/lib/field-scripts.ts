/**
 * Phone + email scripts shown at the top of a field task (2026-12-01, owner).
 * Plain text, filled per task: {me} = whoever is working it, {boss} = the owner's first name,
 * {org} = the task's organization (or a blank to fill), {city} = the city in the task title.
 * Copy rules: never "marketplace", no money/fees, never promise clients, bookings or income.
 */

export type TaskScript = { call: string; email: { subject: string; body: string } };

type Fill = { me: string; boss: string; org: string | null; city: string | null };

const SCRIPTS: Record<string, TaskScript> = {
  calls: {
    call:
`Hi, my name is {me} and I'm calling from Nearest. May I speak with your program manager or whoever runs your teen or youth programs?

(When you reach them)
Nearest connects students with affordable beauty and self-care services from professionals near them. We're giving out free GRANTED cards to students 13 and up in {city}. A student scratches the card, votes for the services they want in their city, and wins a reward: money off a service or a free service.

We'd love to drop off a stack of cards for the students in your program. There's no cost to you or the students. How many students do you usually have each week?

(If yes) What day and time works for a drop-off, and who should we hand them to?
(If they want to think about it) Can I email you the details? What's the best email?
(No answer) Leave a short voicemail with the same intro, then log the call with a call-back day.`,
    email: {
      subject: "Free GRANTED cards for the students at {org}",
      body:
`Hi,

My name is {me} and I'm with Nearest. Nearest connects students with affordable beauty and self-care services from professionals near them.

We're giving out free GRANTED cards to students 13 and up in {city}. A student scratches the card, votes for the services they want most in their city, and wins a reward: money off a service or a free service. There's no cost to your program or your students.

We'd love to drop off cards for the students at {org}. Could you let me know a good day and time, how many students you usually have, and who we should hand them to?

Thank you,
{me}
Nearest`,
    },
  },
  cards: {
    call:
`Hi, this is {me} with Nearest. I'm calling to confirm our GRANTED card drop-off at {org}.

Is the day and time we set still good? Who should we hand the cards to when we get there? And about how many students do you have this week, so we bring the right number?

Great, thank you. We'll see you then.`,
    email: {
      subject: "Confirming our GRANTED card drop-off at {org}",
      body:
`Hi,

This is {me} with Nearest. I'm confirming our GRANTED card drop-off at {org}.

Is the day and time we set still good for you? Please let me know who we should hand the cards to and about how many students you'll have, so we bring the right number.

Thank you,
{me}
Nearest`,
    },
  },
  schools: {
    call:
`Hi, my name is {me} and I'm calling from Nearest. May I speak with someone in student life or the counseling office?

(When you reach them)
Nearest connects students with affordable beauty and self-care services from professionals near them. Students vote for the services they want in their city, and we bring professionals to the areas where students are asking.

We'd like to share it with your students. Could we leave GRANTED cards or a flyer in your office or student center, or is there a newsletter or event where we could be included?

(If yes) Who should I follow up with, and what's the best email?`,
    email: {
      subject: "Nearest for students at {org}",
      body:
`Hi,

My name is {me} and I'm with Nearest. Nearest connects students with affordable beauty and self-care services from professionals near them.

Students vote for the services they want most in their city, and we bring professionals to the areas where students are asking. Students who vote with a GRANTED card can win money off a service or a free service.

We'd love to share Nearest with your students. Could we leave cards or a flyer in your office or student center, or be included in a newsletter or student event?

Thank you,
{me}
Nearest`,
    },
  },
  marketing: {
    call:
`Hi, my name is {me} and I'm with Nearest. Is the owner or manager available?

(When you reach them)
Nearest connects students with affordable beauty and self-care services from professionals near them. A lot of students come through {city}, and we'd love to put up a small poster or leave a few cards or flyers at your counter. Students scan it, vote for the services they want, and can win a reward.

Would that be okay? Where would it go best, and who should we hand it to? What day and time is good to drop it off?`,
    email: {
      subject: "Could Nearest leave a poster or cards at {org}?",
      body:
`Hi,

My name is {me} and I'm with Nearest. Nearest connects students with affordable beauty and self-care services from professionals near them.

We'd love to put up a small poster, or leave a few cards or flyers at your counter, at {org}. Students scan it, vote for the services they want in {city}, and can win a reward. There's no cost to you.

Would that be okay? If so, let me know where it would go best, who we should hand it to, and a good day and time to drop it off.

Thank you,
{me}
Nearest`,
    },
  },
  pros: {
    call:
`Hi, is this the nail tech / lash tech / braider / barber / stylist? My name is {me} and I'm with Nearest.

Nearest connects students looking for affordable beauty and self-care services with professionals who want to grow their clientele. Students in {city} have been voting for the services they want, and we're looking for professionals there.

It's free to join. You list your services, show your work and set your own hours and prices, and students near you can find you and book in the app.

Can I send you the sign-up link? What's the best email or number?`,
    email: {
      subject: "Students in {city} are asking for your services",
      body:
`Hi,

My name is {me} and I'm with Nearest. Nearest connects students looking for affordable beauty and self-care services with professionals who want to grow their clientele.

Students in {city} have been voting for the services they want, and we're looking for professionals there. It's free to join: you list your services, show your work, and set your own hours and prices, and students near you can find you and book in the app.

If you'd like to join, reply and I'll send you your sign-up link.

Thank you,
{me}
Nearest`,
    },
  },
  popups: {
    call:
`Hi, my name is {me} and I'm with Nearest. I'm calling about your event. Are you taking vendors or community tables?

Nearest connects students with affordable beauty and self-care services from professionals near them. We'd like a table where students can vote and beauty professionals can sign up.

What are the dates, the times, and is there a cost for a table? Who should I send our information to?

(If there's a cost, don't agree to it. Write it down and send it to {boss} to OK.)`,
    email: {
      subject: "Nearest table at your event",
      body:
`Hi,

My name is {me} and I'm with Nearest. Nearest connects students with affordable beauty and self-care services from professionals near them.

We'd love to have a table at your event, where students can vote and beauty professionals can sign up. Could you send me the dates and times, how vendor or community tables work, and any cost?

Thank you,
{me}
Nearest`,
    },
  },
  edu: {
    call:
`Hi, my name is {me} and I'm with Nearest. I love your tutorials.

Nearest connects students with affordable beauty and self-care services from professionals near them, and we're putting together training videos for the professionals on Nearest.

Would you be open to recording a step-by-step video, start to finish, showing every product you use? What would your price be?`,
    email: {
      subject: "Training video for Nearest",
      body:
`Hi,

My name is {me} and I'm with Nearest. I love your tutorials.

Nearest connects students with affordable beauty and self-care services from professionals near them, and we're putting together training videos for the professionals on Nearest.

Would you be open to recording a step-by-step video, start to finish, showing every product you use? If so, what would your price be?

Thank you,
{me}
Nearest`,
    },
  },
};

/** The city in a task title like "Find and call 3 youth programs in Lake Dallas". */
export function cityFromTitle(title: string): string | null {
  const m = title.match(/\bin ((?:[A-Z][A-Za-z.'-]*)(?: [A-Z][A-Za-z.'-]*)*)/);
  return m ? m[1].trim() : null;
}

/** The scripts for a task, filled in — or null when the task isn't phone/email work. */
export function scriptsFor(kind: string, title: string, f: Omit<Fill, "city"> & { city?: string | null }): TaskScript | null {
  const s = SCRIPTS[kind];
  if (!s) return null;
  const city = f.city ?? cityFromTitle(title);
  const fill = (t: string) => t
    .replaceAll("{me}", f.me || "[your name]")
    .replaceAll("{boss}", f.boss || "your owner")
    .replaceAll("{org}", f.org || "[organization]")
    .replaceAll("{city}", city || "[city]");
  return { call: fill(s.call), email: { subject: fill(s.email.subject), body: fill(s.email.body) } };
}
