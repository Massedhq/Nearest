import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * WHAT'S NEW (2026-12-14, owner: "anytime we make changes there needs to be an update in the app — it needs to fall in
 * notifications, not on the front of the phone like a big announcement").
 * Every change that people will notice gets ONE entry here. The cron sweep drops it quietly into the bell of everyone
 * in its audience — no phone push, no pop-up, no banner — once per person (ref_id "whatsnew:<id>"), linking to the guide.
 * Only entries from the last SEND_DAYS are sent, so a new account isn't flooded with old news.
 * Audiences: student (students + partner clients), pro (professionals), admin (owners + staff, admin bell).
 */
export type Audience = "student" | "pro" | "admin";
export type Update = { id: string; date: string; audience: Partial<Record<Audience, { title: string; body: string; href?: string }>> };

const SEND_DAYS = 14;

export const UPDATES: Update[] = [
  {
    id: "2026-12-12-custom-links", date: "2026-12-12",
    audience: {
      pro: { title: "New: custom booking links", body: "Make a service just for one person and send them a private link to book it. Menu → Custom booking links.", href: "/pro/custom-links" },
      student: { title: "Booking links from your professional", body: "Your professional can now send you a private link for a service made just for you. Open it, pick a time and pay like any booking.", href: "/guide" },
      admin: { title: "Professionals can send custom booking links", body: "Pros can now make a one-person service and send a private booking link. See the guide topic Custom booking links.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-12-cash-app", date: "2026-12-12",
    audience: {
      student: { title: "Paying with Cash App works smoother", body: "After paying with Cash App you now land on a confirmation screen, even if Cash App opens a different browser. Don't pay twice — your booking is confirmed.", href: "/guide" },
      admin: { title: "Cash App payments fixed", body: "Clients who pay with Cash App now get a confirmation page and their booking is confirmed automatically.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-13-view-appointment", date: "2026-12-13",
    audience: {
      student: { title: "View appointment links fixed", body: "The View appointment button in your emails now opens your booking. If you're signed in to a different account, it tells you which one to use.", href: "/guide" },
    },
  },
  {
    id: "2026-12-14-review-photos", date: "2026-12-14",
    audience: {
      student: { title: "More photos and a video at Finish", body: "When you finish an appointment you can now add up to 3 more photos and one short video. Retake works right away, and close-ups stay close.", href: "/guide" },
      pro: { title: "Review photos: replace, video and auto-approval", body: "Swap any of your review photos before the client answers. Adult clients who don't answer in a few days are approved automatically. Clients can add their own photos and a video too.", href: "/pro/guide" },
      admin: { title: "Review photos and videos updated", body: "Clients add more photos + a video at Finish, pros can replace theirs, and adult clients who don't answer are approved automatically (Rules & Settings → Appointment).", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-14-recent-album", date: "2026-12-14",
    audience: {
      pro: { title: "Recent bookings are now an album", body: "Your partner page shows your recent booking photos as one album card. Clients tap Open album to see them by service.", href: "/pro/guide" },
    },
  },
  {
    id: "2026-12-14-sales-track", date: "2026-12-14",
    audience: {
      admin: { title: "Sales Track updated", body: "Sales Track now shows the professionals who came in through your link and how many were booked this month.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-15-album-book", date: "2026-12-15",
    audience: {
      pro: { title: "Every album group can be booked", body: "Each style in your Recent bookings album now has a Book button, even if you renamed or changed that service. If it's no longer on your menu, clients get See services to book.", href: "/pro/guide" },
    },
  },
  {
    id: "2026-12-15-campaign-outreach", date: "2026-12-15",
    audience: {
      admin: { title: "New: Campaign Outreach", body: "A calling workspace for business outreach campaigns (first one: Nearest GRANTED donut shops). Import the business list, add callers with an access number, hand out lists and follow every call. See the guide topic Campaign Outreach.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-15-golden-ticket", date: "2026-12-15",
    audience: {
      student: { title: "Find the Golden Ticket", body: "Every GRANTED Golden Card is a Golden Ticket. If you claim one, you'll get a celebration with gold confetti, and the reward goes straight onto your account.", href: "/guide" },
      admin: { title: "Golden Cards are now Golden Tickets", body: "When a student claims a Golden Card, they see a one-time \"Congratulations, you have the Golden Ticket\" screen with gold confetti and get a notification. Nothing else about the Golden Cards changed.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-20-owner-caller", date: "2026-12-20",
    audience: {
      admin: { title: "Work the calling list yourself", body: "Campaign Outreach now has Work the calling list myself. It opens the caller workspace with your own login, so you can make calls before you hire anyone.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-20-card-wording", date: "2026-12-20",
    audience: {
      student: { title: "Clearer GRANTED card screens", body: "Golden Card holders now see \"Your Golden Card reward is confirmed.\" When you pass a Black Card, the screen tells the next student to tap the card with their phone.", href: "/guide" },
    },
  },
  {
    id: "2026-12-20-links-tab", date: "2026-12-20",
    audience: {
      admin: { title: "New Links tab", body: "All links lists every Nearest address with Copy and Open. GRANTED cards walkthrough shows the Golden and Black Card start to finish.", href: "/admin/links" },
    },
  },
  {
    id: "2026-12-20-golden-hidden", date: "2026-12-20",
    audience: {
      student: { title: "Fewer steps after you vote", body: "If you picked your school when you voted, verifying now only asks your graduation year.", href: "/guide" },
      admin: { title: "Golden Tickets stay hidden", body: "A Golden Card now reads as a Black Card everywhere until it's on the student's account. The verify step no longer asks for the school again after a vote.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-21-co-areas", date: "2026-12-21",
    audience: {
      admin: { title: "Campaign Outreach areas", body: "Call Assignments now shows who has which area and lets you assign North, East, South or West DFW and several cities at once — without doubling up anyone's work.", href: "/admin/co/assignments#areas" },
    },
  },
  {
    id: "2026-12-21-co-areas-2", date: "2026-12-21",
    audience: {
      admin: { title: "Call Assignments: see and clear areas", body: "Who has which area now shows every city each employee has. Take areas off someone, clear one person or start over. Taken cities aren't offered when you assign, nothing is pre-selected, and Who got what opens inside Nearest.", href: "/admin/co/assignments#areas" },
    },
  },
  {
    id: "2026-12-21-co-access-number", date: "2026-12-21",
    audience: {
      admin: { title: "See and resend access numbers", body: "Campaign Outreach → Employees: Show access number, then copy it or send a ready message with the sign-in link. Older numbers need one Reset first.", href: "/admin/co/employees" },
    },
  },
  {
    id: "2026-12-21-co-call-sheet", date: "2026-12-21",
    audience: {
      admin: { title: "Call sheets for spreadsheet callers", body: "Campaign Outreach → an employee's page: download an Excel call sheet of their assigned businesses, then upload it back filled in — every row becomes a call report.", href: "/admin/co/employees" },
    },
  },
  {
    id: "2026-12-21-co-delete-employee", date: "2026-12-21",
    audience: {
      admin: { title: "Deny access or delete an employee", body: "Campaign Outreach → Employees: Deny access (can be given back) or Delete to close the account for good. Their call reports are kept.", href: "/admin/co/employees" },
    },
  },
  {
    id: "2026-12-21-co-sheet-link", date: "2026-12-21",
    audience: {
      admin: { title: "Call sheet links update themselves", body: "Campaign Outreach → an employee → Call sheet: send their private link once. It always downloads their current list, and they upload the finished sheet there.", href: "/admin/co/employees" },
    },
  },
  {
    id: "2026-12-21-co-areas-fill", date: "2026-12-21",
    audience: {
      admin: { title: "Saved areas now fill themselves", body: "Campaign Outreach: when you save a region or city as an employee's area, every ready business there goes on their list and call sheet automatically.", href: "/admin/co/assignments" },
    },
  },
  {
    id: "2026-12-22-contributor-badge",
    date: "2026-12-22",
    audience: {
      student: { title: "Community Contributor badge", body: "Some professionals now show a Community Contributor badge — it means they gave a free service to a Nearest student. Tap it to learn more.", href: "/guide" },
      pro: { title: "Earn the Community Contributor badge", body: "Once your one free service is finished, the Community Contributor badge shows under your name on your profile and partner page.", href: "/pro/guide" },
      admin: { title: "Community Contributor badge", body: "Professionals now earn a Community Contributor badge automatically once their free service is completed.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-22-tap-my-card",
    date: "2026-12-22",
    audience: {
      student: { title: "Tap your GRANTED card to your phone", body: "Your card's number and code now fill in when you tap the card to your phone. Once you're verified, tap Activate my card on Cards — no store employee needed.", href: "/guide" },
      admin: { title: "Tap my card + Activate (no store PIN)", body: "Students now tap a GRANTED card to fill in its number and code, then tap Activate my card once verified. Stores no longer need a secret number. Golden Cards have a 4-digit code, Black Cards 3.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-22-target-list", date: "2026-12-22",
    audience: {
      admin: { title: "New: Target List", body: "A new Target List section in the admin menu lists school districts, colleges, cities, counties, state and federal agencies, workforce boards and community organizations with their purchasing office and person in charge. Track status, notes and follow-up days, or download it as a spreadsheet.", href: "/admin/targets" },
    },
  },
  {
    id: "2026-12-22-co-script-buttons", date: "2026-12-22",
    audience: {
      admin: { title: "Campaign Outreach: script up top, buttons readable", body: "In the calling workspace the phone script now sits right under the business name and phone number, and the Save, Copy and Next buttons show their words clearly.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-22-co-release-stop-script", date: "2026-12-22",
    audience: {
      admin: { title: "Campaign Outreach: second phone script", body: "Callers now see two script tabs: the approved campaign script and the Black Card Release Stop script. They can open whichever they're comfortable using.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-23-model-call-photos", date: "2026-12-23",
    audience: {
      student: { title: "Model Call photos show the whole look", body: "Inspiration photos are no longer zoomed in, long photos get a longer card, and a video plays from the small tile with the red play button.", href: "/guide" },
      pro: { title: "Adjust your Model Call photos", body: "Your inspiration photos now show whole on the card. Drag and zoom each one under How it shows on your card. Your video plays from the small tile on the photo.", href: "/pro/guide" },
      admin: { title: "Model Call photos fixed", body: "Inspiration photos show whole (long photos get a longer card), pros can drag/zoom each photo, and the video plays from the small 360° tile.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-23-not-a-student", date: "2026-12-23",
    audience: {
      pro: { title: "More people can book your public Model Calls", body: "The front page now has I am a student and I am not a student. Visitors can browse professionals and Model Calls (no prices shown) and create an account to book.", href: "/pro/guide" },
      admin: { title: "Front page: I am a student / I am not a student", body: "Both buttons open /browse — professionals and Model Calls with no prices, no account needed to look. Students see the pros they can book; non-students see pros with a public profile. Booking asks for an account.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-23-mc-requirements", date: "2026-12-23",
    audience: {
      pro: { title: "Add your own Model Call requirements", body: "Create / Edit Model Call now has more ready-made requirements (clean hair, blow-dried, detangled) and + Add a requirement for your own check boxes.", href: "/pro/guide" },
    },
  },
  {
    id: "2026-12-23-photo-lock", date: "2026-12-23",
    audience: {
      pro: { title: "Model Call photos stay put", body: "Your photo is locked while you scroll. Zoom in, tap Move this photo, then Done moving. Photos can't slide off and leave a gap anymore.", href: "/pro/guide" },
      admin: { title: "Fix a pro's Model Call photo", body: "Review account → Model Call photos lets you set how each photo sits on the card. Photos that had slid now snap back inside.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-fluffy-ponytail", date: "2026-12-25",
    audience: {
      student: { title: "Free class: The Fluffy Ponytail", body: "Be a model for a free Fluffy Ponytail, every Sunday. Find it under Model Calls. Your spot is held while you're verified, then you have 24 hours to sign up.", href: "/guide" },
      pro: { title: "Free class: The Fluffy Ponytail", body: "Learn the Fluffy Ponytail free, every Sunday — tools, materials and hair provided. It's under your Model Calls, with spots left for your city.", href: "/pro/guide" },
      admin: { title: "Free classes are ready", body: "Admin → Free classes: the class link, Sundays, the class bag, rosters and hair spots by city. It shows under Model Calls, not on the front page.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-free-classes-setup", date: "2026-12-25",
    audience: {
      student: { title: "Free classes: waiver and schedule", body: "Models now sign a short waiver when signing up for a free class (a parent or guardian signs if you're under 18). Each class shows check-in, class and after-class times.", href: "/guide" },
      pro: { title: "Free classes show their full schedule", body: "Each free class under Model Calls shows check-in, class and after-class times, what's included, and spots left in your city.", href: "/pro/guide" },
      admin: { title: "Set up any free class", body: "Admin → Free classes → + New free class: everything on one screen, as many dates as you want, its own link on save, Preview as a student or pro, then Publish live. Waivers and check-in are on each date's roster.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-model-call-names", date: "2026-12-25",
    audience: {
      student: { title: "Complimentary model calls have their own page", body: "Free class model calls now show their own name (like Signature Fluffy Ponytail), what's included for you, About this model call and What to bring.", href: "/guide" },
      admin: { title: "Free classes: a separate name and lists for students", body: "Each free class now has a model call name students see (must differ from the class name), its own What's included list and What to bring for students.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-media-required", date: "2026-12-25",
    audience: {
      student: { title: "Free model calls: photos and video are part of it", body: "These model calls help professionals build their portfolios, so agreeing to photos, video and promotional use is now required to sign up.", href: "/guide" },
      admin: { title: "Class waiver: media consent is required", body: "Models must agree to photos, video and promotional use to sign up for a free class — there's no No option anymore.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-two-links", date: "2026-12-25",
    audience: {
      admin: { title: "Free classes: separate student and pro links", body: "Each free class now has a professionals' link (/class/…) and its own students' link (/model-call/…), both with Copy on Admin → Free classes.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-pro-expect", date: "2026-12-25",
    audience: {
      pro: { title: "Free classes: what to expect from your model", body: "Each free class now tells you what to expect from your student model.", href: "/pro/guide" },
      admin: { title: "Free classes: What to expect for pros", body: "Professionals now see What to expect from your student model instead of Before you come and What to bring — those show only to students.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-invite", date: "2026-12-25",
    audience: {
      student: { title: "Free model calls: invite a friend", body: "Free class pages now show spots left for models and professionals, with Invite a student and Invite a professional buttons — no account needed to share.", href: "/guide" },
      pro: { title: "Free classes: invite others", body: "Free class pages show professional seats and student model spots left, with buttons to invite a professional or a student — share before you register.", href: "/pro/guide" },
      admin: { title: "Free classes: invite buttons on every class page", body: "Everyone sees both counters for the picked date plus Invite a professional / Invite a student share buttons with their own messages and links.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-browse-model-call", date: "2026-12-25",
    audience: {
      admin: { title: "Browse page: students see the model call only", body: "On usenearest.com → I'm a student, the free class now shows as the students' model call with one button to the student link — no professional button there. The not-a-student side still shows both buttons.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-class-eligibility", date: "2026-12-25",
    audience: {
      student: { title: "Free model calls: who can join", body: "Some free model calls are for students only, some are open to everyone. You can share any of them — even ones you can't join.", href: "/guide" },
      admin: { title: "Free classes: Who can be a model", body: "New setting when you set up a free class — Students only, Non-students only or Open to everyone. It decides which browsing section lists it and who can register as a model.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-25-front-three-doors", date: "2026-12-25",
    audience: {
      pro: { title: "A front-page door for professionals", body: "usenearest.com now has an I am a professional section where professionals see Nearest's free professional classes and can join.", href: "/pro/guide" },
      admin: { title: "Front page: three audiences", body: "I am a student, I am not a student and I am a professional each open their own section. Professionals see the free classes there; students and non-students only see the model call.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-26-class-remove-date", date: "2026-12-26",
    audience: {
      admin: { title: "Remove a free class date", body: "Saved dates on a free class now have Remove. A date nobody signed up for is deleted when you save; a date with sign-ups is cancelled and everyone on it is emailed.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-26-class-state", date: "2026-12-26",
    audience: {
      admin: { title: "Free classes: pick a state", body: "Each free class date now has a State list next to the city, and Only these cities has its own State list — classes aren't limited to Texas cities anymore.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-model-waitlist", date: "2026-12-27",
    audience: {
      admin: { title: "Non-students can sign up to be models", body: "\"I am not a student\" now says students get priority, offers Invite a student for a guaranteed seat, and lets non-students sign up as models. See them at the bottom of Free classes and email them a model call link.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-model-standby", date: "2026-12-27",
    audience: {
    student: { title: "Not a student? Pick your date on standby", body: "Non-students can now pick a date for a free model call. Students get priority, so you'll be on standby — bring a student or have a student or hairstylist register with your invite link for a guaranteed confirmed seat.", href: "/guide" },
    pro: { title: "Invited by a model? Your seat confirms theirs", body: "If a non-student model sends you their invite link and you register for the same free class date, their seat is confirmed.", href: "/pro/guide" },
    admin: { title: "Non-student models on standby", body: "Students-first free classes now let non-students pick a date on standby. Invite links confirm their seat; open spots go to them 7 days before class (Rules & Settings → Free classes).", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-hub", date: "2026-12-27",
    audience: {
      admin: { title: "Counselors Outreach Corner (Nearest Hub)", body: "A new portal at usenearest.com/hub where employees sign in with an access number and collect school counselors — name, title, phone, email, days and office hours. Schools turn Ready to contact automatically.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-class-signup-alerts", date: "2026-12-27",
    audience: {
      admin: { title: "A bell and email for every free class sign-up", body: "You're now told each time someone registers or is officially signed up for a free class. Free classes also lists the latest sign-ups at the top.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-class-signup-profile", date: "2026-12-27",
    audience: {
      admin: { title: "Tap a sign-up to see their profile and waiver", body: "Every free class sign-up now opens its own page: who they are, their verification, their seat and their waiver.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-hub-team-feed", date: "2026-12-27",
    audience: {
      admin: { title: "Hub: see what the team added", body: "The Hub and Schools & counselors now open with Added by the team: who added each school and counselor, newest first, so nobody contacts the same place twice.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-class-hold-spots", date: "2026-12-27",
    audience: {
      admin: { title: "Free classes: hold spots yourself", body: "Open a class, pick a date on the roster and type how many professional seats or model spots to hold. They count as taken, so everyone sees fewer left.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-27-choose-workspace", date: "2026-12-27",
    audience: {
      admin: { title: "Signing in opens Choose workspace", body: "Signing in and the phone apps now open Choose workspace instead of your professional account. The main owner also sees Nearest Hub there.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-28-nearest-classroom", date: "2026-12-28",
    audience: {
      student: { title: "Become a Nearest Model", body: "Enroll once in Nearest Classroom for complimentary hairstyles through our workshops and model calls — with early access to register first. Account → My Nearest Classroom.", href: "/guide" },
      pro: { title: "Free hands-on training", body: "Enroll once in Nearest Classroom to hear about free training workshops first and get early access to register. Home → My Nearest Classroom.", href: "/pro/guide" },
      admin: { title: "Nearest Classroom", body: "Professional and model enrollments, the Classroom Terms, early access dates on free classes and member notices are in Professional Outreach → Nearest Classroom.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-29-signup-tab", date: "2026-12-29",
    audience: {
      admin: { title: "Model & Professional Sign-Up tab", body: "Sign-ups and free classes now have their own menu tab. Hide or show the Free Training and Become a Model cards, and take classes offline, from one page.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-29-trending-now", date: "2026-12-29",
    audience: {
      student: { title: "Trending now", body: "The top of Explore now shows the styles everyone's booking this week and what's trending on social media. Tap one to see who does it.", href: "/guide" },
      admin: { title: "Trending Styles tab", body: "Add styles you see trending on Instagram, TikTok and more to the moving Trending now strip, take them down, or hide the strip.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-29-sample-profiles", date: "2026-12-29",
    audience: {
      student: { title: "Sample profiles", body: "Under the real professionals in Explore you may see Sample profiles. Tap Request This Service to tell us what you want near you.", href: "/guide" },
      pro: { title: "Sample profiles", body: "Students may see labeled Sample profiles after every real professional. They can't be booked and never take your spot — you always show first.", href: "/pro/guide" },
      admin: { title: "Marketplace Demo Profiles", body: "50 sample professionals are ready (inactive, no photos yet). Add photos, then activate them. Service requests from them are listed there too.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-30-growth-partners", date: "2026-12-30",
    audience: {
      student: { title: "Nearest LIVE is paused", body: "The GRANTED card campaign is paused, so usenearest.com/live opens the student vote. Rewards already on your account still work at checkout.", href: "/guide" },
      pro: { title: "Nearest Growth Partners", body: "Some people now share personal Nearest links to introduce professionals. Joining through one is the same free sign-up and rules — nothing changes for you.", href: "/pro/guide" },
      admin: { title: "Growth Partners", body: "The Texas 100 Growth Partner program is built: invitations, approvals, spots per state, commissions, payouts (off until you test them) and agreements. The Black & Golden Card campaign is switched off — turn it on any time.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-31-student-side", date: "2026-12-31",
    audience: {
      pro: { title: "In school yourself?", body: "Add a Student side to your same login (Menu → I'm also a student), verify like any student, and book other professionals at student prices — no second account.", href: "/pro/guide" },
      admin: { title: "One login, two sides", body: "Professionals who are also students can add a Student side to their login. Their student verification shows in the Verification Queue as usual.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-31-consent-forms", date: "2026-12-31",
    audience: {
      student: { title: "Consent forms for some services", body: "If your booking says Form needed, answer a few quick questions and sign before check-in. Under 18, your parent or guardian signs by email.", href: "/guide" },
      pro: { title: "Client consent forms", body: "Menu → Consent forms: turn on ready-made forms for facials, waxing, lashes, brows and hair color, pick your services and add your own questions. Clients sign before check-in.", href: "/pro/guide" },
      admin: { title: "Client consent forms", body: "Pros can require signed consent forms per service. Signed forms show in Bookings → All details with a PDF.", href: "/admin/guide" },
    },
  },
  {
    id: "2026-12-31-home-page", date: "2026-12-31",
    audience: {
      admin: { title: "Home page switches", body: "The home page shows your photo design with everyone in the photo; the original design is saved as a switch, and the supporters rows are hidden for now. Both switches are in Admin → Supporters.", href: "/admin/supporters" },
    },
  },
  {
    id: "2027-01-01-home-brand", date: "2027-01-01",
    audience: {
      admin: { title: "Home page: original logo + results", body: "The home page uses the original Nearest logo over the six-person photo, with no extra Create Account button. See visits, door picks and sign-ups in Overview → Home page results.", href: "/admin/home-stats" },
    },
  },
  {
    id: "2027-01-01-home-designs", date: "2027-01-01",
    audience: {
      admin: { title: "Four home page designs to switch between", body: "Admin → Supporters → Home page design now has Photo, Campus, Studio and Original. Preview any of them, pick one, and compare them in Home page results.", href: "/admin/supporters" },
    },
  },
  {
    id: "2027-01-01-home-photos-bright", date: "2027-01-01",
    audience: {
      admin: { title: "Home page photos are brighter", body: "The shading over the home page photos is lighter and sits lower on the Photo, Campus and Studio designs, so everyone in the photo is easy to see.", href: "/admin/supporters" },
    },
  },
  {
    id: "2027-01-01-page-designs-tab", date: "2027-01-01",
    audience: {
      admin: { title: "Home Page → Page designs", body: "The home page design switch has its own tab now. Preview shows a bar with Back to Page designs so you land right where you were. The Studio shadow starts under Grooming, on Campus the photo stays clear and the fade starts behind I am a student, and the bottom words no longer run into the bar or corner lines.", href: "/admin/home-designs" },
    },
  },
];

/** Cron: put each recent update in its audience's bell once. Quiet — no push. */
export async function sendWhatsNew() {
  let sent = 0;
  for (const u of UPDATES) {
    if (Date.now() - new Date(`${u.date}T12:00:00-06:00`).getTime() > SEND_DAYS * 86400000) continue;
    const ref = `whatsnew:${u.id}`;
    for (const [aud, n] of Object.entries(u.audience) as [Audience, { title: string; body: string; href?: string }][]) {
      if (aud === "admin") {
        const r = await db.execute(sql`insert into admin_notifications (user_id, kind, title, body, href)
          select m.user_id, ${ref}, ${n.title}, ${n.body}, ${n.href ?? null} from admin_members m
          where not exists (select 1 from admin_notifications a where a.user_id = m.user_id and a.kind = ${ref})`);
        sent += r.rowCount ?? 0;
      } else {
        const types = aud === "student" ? sql`('student','customer')` : sql`('professional')`;
        const r = await db.execute(sql`insert into notifications (user_id, kind, title, body, href, ref_id)
          select u.id, 'whats_new', ${n.title}, ${n.body}, ${n.href ?? null}, ${ref} from users u
          where u.account_type in ${types} and u.status = 'active'
            and not exists (select 1 from admin_members m where m.user_id = u.id)
            and not exists (select 1 from notifications x where x.user_id = u.id and x.ref_id = ${ref})`);
        sent += r.rowCount ?? 0;
      }
    }
  }
  return { sent };
}
