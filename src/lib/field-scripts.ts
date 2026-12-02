/**
 * Phone + email scripts shown at the top of a field task (2026-12-01, owner; rewritten 2026-12-02 to the
 * owner's "Community Outreach & Student Access Initiative" wording).
 * Plain text, filled per task: {me} = the assistant the task is for (else whoever is viewing it),
 * {org} = the task's organization (or a blank to fill), {city} = the city in the task title.
 * Everyone calling is "the Director of Outreach for Nearest".
 * Copy rules: never "marketplace", no ages, no "verified", no card counts, no dollar amounts or "free service",
 * never promise clients, bookings or income. Students vote for SERVICES they want, never prices.
 */

export type TaskScript = { call: string; email: { subject: string; body: string }; answers?: { q: string; a: string }[] };

type Fill = { me: string; boss: string; org: string | null; city: string | null };

/** "If they ask additional questions" — have these ready instead of explaining everything up front. */
const ANSWERS: { q: string; a: string }[] = [
  { q: "Is there a cost to our organization?", a: "No, there is absolutely no cost to your organization to participate in this initiative or receive our promotional materials." },
  { q: "Who qualifies?", a: "Nearest is available to eligible high school, college and trade school students, including students enrolled in online programs." },
  { q: "What are students voting for?", a: "Students are voting for the types of services they would like to see available in their community. This helps Nearest identify which categories of professionals to bring into their area." },
  { q: "What is a Nearest GRANTED card?", a: "It's a promotional benefit that gives eligible students access to savings toward qualifying services through Nearest." },
  { q: "What are our responsibilities?", a: "We simply ask that you make the materials accessible to your students. Nearest handles the student registration, verification and booking process." },
  { q: "Do we have to distribute the cards ourselves?", a: "We can provide materials for individual distribution or a promotional display that allows students to access the information independently." },
  { q: "Where can we learn more?", a: "You can visit us at usenearest.com or contact our outreach department at info@usenearest.com." },
];

const SIGN = `Thank you,
{me}
Director of Outreach, Nearest`;

const SCRIPTS: Record<string, TaskScript> = {
  // Script 1 — churches, charities, youth programs and community organizations
  calls: {
    call:
`Initial introduction
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community. May I speak with the person who oversees your community outreach or student programs?

If you're transferred to someone new, introduce yourself again
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Once connected with the appropriate person
Thank you for taking my call.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices.

As part of our community outreach initiative, we're connecting with local organizations, churches and community programs to make this resource available to their students and families.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to the students within your organization by providing complimentary promotional materials and Nearest GRANTED cards.

Is that something your organization would be open to?

Once they agree
Wonderful! We can provide individual cards, promotional posters or a tabletop display, depending on what works best for your organization.

Who would be our best point of contact to coordinate the delivery of those materials?

And what's the best email address for us to send your confirmation and additional information?

Thank you so much for your time. We're excited to have {org} on board, and we look forward to extending this opportunity to your students.`,
    email: {
      subject: "A student initiative coming to the {city} community",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices. As part of our community outreach initiative, we're connecting with local organizations, churches and community programs to make this resource available to their students and families.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to the students at {org} by providing complimentary promotional materials and Nearest GRANTED cards. We can provide individual cards, promotional posters or a tabletop display, depending on what works best for you.

If you're open to it, please let me know the best point of contact to coordinate delivery.

${SIGN}`,
    },
    answers: ANSWERS,
  },
  // Confirming a delivery that's already set up
  cards: {
    call:
`Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm calling to confirm the delivery of our promotional materials and Nearest GRANTED cards to {org}.

Is the day and time we set still good for you? And who should we ask for when we arrive?

Thank you so much. We look forward to extending this opportunity to your students.`,
    email: {
      subject: "Confirming the delivery of your Nearest materials",
      body:
`Hi,

This is {me}, Director of Outreach for Nearest. I'm confirming the delivery of our promotional materials and Nearest GRANTED cards to {org}.

Is the day and time we set still good for you? Please let me know who we should ask for when we arrive.

We look forward to extending this opportunity to your students.

${SIGN}`,
    },
    answers: ANSWERS,
  },
  // Colleges and trade schools — same initiative, asking for student life / counseling
  schools: {
    call:
`Initial introduction
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community. May I speak with someone in student life or the counseling office?

If you're transferred to someone new, introduce yourself again
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Once connected with the appropriate person
Thank you for taking my call.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices.

As part of our community outreach initiative, we're connecting with local schools and organizations to make this resource available to their students.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to your students by providing complimentary promotional materials and Nearest GRANTED cards.

Is that something your office would be open to?

Once they agree
Wonderful! We can provide individual cards, promotional posters or a tabletop display, depending on what works best for your campus.

Who would be our best point of contact to coordinate the delivery of those materials?

And what's the best email address for us to send your confirmation and additional information?

Thank you so much for your time. We're excited to have {org} on board, and we look forward to extending this opportunity to your students.`,
    email: {
      subject: "A student initiative for the students at {org}",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices. As part of our community outreach initiative, we're connecting with local schools and organizations to make this resource available to their students.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to your students by providing complimentary promotional materials and Nearest GRANTED cards. We can provide individual cards, promotional posters or a tabletop display, depending on what works best for your campus.

If you're open to it, please let me know the best point of contact to coordinate delivery.

${SIGN}`,
    },
    answers: ANSWERS,
  },
  // Local businesses — same initiative, asking for the owner or manager
  marketing: {
    call:
`Initial introduction
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community. May I speak with the owner or manager?

If you're transferred to someone new, introduce yourself again
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Once connected with the appropriate person
Thank you for taking my call.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices.

As part of our community outreach initiative, we're connecting with local businesses to make this resource available to the students and families they serve.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to the students who visit {org} by providing complimentary promotional materials and Nearest GRANTED cards.

Is that something your business would be open to?

Once they agree
Wonderful! We can provide individual cards, a promotional poster or a tabletop display, depending on what works best for your space.

Who would be our best point of contact to coordinate the delivery of those materials?

And what's the best email address for us to send your confirmation and additional information?

Thank you so much for your time. We're excited to have {org} on board.`,
    email: {
      subject: "A student initiative coming to the {city} community",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding a student initiative we're bringing to the {city} community.

Nearest is a student-focused booking platform that connects students with beauty and self-care professionals who offer services at student-friendly prices. As part of our community outreach initiative, we're connecting with local businesses to make this resource available to the students and families they serve.

We're currently inviting students to vote for the services they would like to see available in their community. In appreciation of their participation, students who vote will receive a Nearest GRANTED card that can be used toward eligible services.

We would love to extend this opportunity to the students who visit {org} by providing complimentary promotional materials and Nearest GRANTED cards. We can provide individual cards, a promotional poster or a tabletop display, depending on what works best for your space.

If you're open to it, please let me know the best point of contact to coordinate delivery.

${SIGN}`,
    },
    answers: ANSWERS,
  },
  pros: {
    call:
`Hi, is this the nail tech / lash tech / braider / barber / stylist? My name is {me}, and I'm the Director of Outreach for Nearest.

Nearest connects students looking for affordable beauty and self-care services with professionals who want to grow their clientele. Students in {city} have been voting for the services they want, and we're looking for professionals there.

It's free to join. You list your services, show your work and set your own hours and prices, and students near you can find you and book in the app.

Can I send you the sign-up link? What's the best email or number?`,
    email: {
      subject: "Students in {city} are asking for your services",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. Nearest connects students looking for affordable beauty and self-care services with professionals who want to grow their clientele.

Students in {city} have been voting for the services they want, and we're looking for professionals there. It's free to join: you list your services, show your work, and set your own hours and prices, and students near you can find you and book in the app.

If you'd like to join, reply and I'll send you your sign-up link.

${SIGN}`,
    },
  },
  // Script 2 — event coordinators and event partners
  popups: {
    call:
`Initial introduction
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding your upcoming [event name]. May I speak with the event coordinator or the person who handles community partnerships?

If you're transferred to someone new, introduce yourself again
Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding your upcoming [event name].

Once connected with the appropriate person
Thank you for taking my call.

Nearest is a student-focused booking platform that makes beauty and self-care services more affordable and accessible to students.

We're currently connecting with local events and organizations throughout the community to introduce our student initiative and extend additional benefits to students in attendance.

We would love to contribute to your upcoming event by providing Nearest GRANTED cards and promotional materials for your student attendees, at no cost to your organization.

These cards give students an opportunity to save on eligible beauty, grooming and self-care services.

Would you be open to including Nearest GRANTED cards as part of your event?

Once they agree
Wonderful! Approximately how many students are you anticipating at your event?

We'll coordinate getting the promotional materials and cards over to your organization before the event.

Who would be our best point of contact, and what's the best email address to send your confirmation and additional information?

Thank you so much for allowing us to be part of your upcoming event. We're excited to have {org} on board and look forward to working with you.`,
    email: {
      subject: "Nearest GRANTED cards for your upcoming event",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. I'm reaching out regarding your upcoming [event name].

Nearest is a student-focused booking platform that makes beauty and self-care services more affordable and accessible to students. We're currently connecting with local events and organizations throughout the community to introduce our student initiative and extend additional benefits to students in attendance.

We would love to contribute to your upcoming event by providing Nearest GRANTED cards and promotional materials for your student attendees, at no cost to your organization. These cards give students an opportunity to save on eligible beauty, grooming and self-care services.

If you're open to it, please let me know approximately how many students you're anticipating and the best point of contact, and we'll coordinate getting the materials to you before the event.

${SIGN}`,
    },
    answers: ANSWERS,
  },
  edu: {
    call:
`Hi, my name is {me}, and I'm the Director of Outreach for Nearest. I love your tutorials.

Nearest connects students with affordable beauty and self-care services from professionals near them, and we're putting together training videos for the professionals on Nearest.

Would you be open to recording a step-by-step video, start to finish, showing every product you use? What would your price be?`,
    email: {
      subject: "Training video for Nearest",
      body:
`Hi,

My name is {me}, and I'm the Director of Outreach for Nearest. I love your tutorials.

Nearest connects students with affordable beauty and self-care services from professionals near them, and we're putting together training videos for the professionals on Nearest.

Would you be open to recording a step-by-step video, start to finish, showing every product you use? If so, what would your price be?

${SIGN}`,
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
  return { call: fill(s.call), email: { subject: fill(s.email.subject), body: fill(s.email.body) }, answers: s.answers };
}
