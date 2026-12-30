import { sweep, sendReminders, stepUpPrices } from "@/lib/enforcement";
import { releaseExpiredHolds } from "@/lib/entry";

// One job failing must never stop the jobs after it (outreach used to stop silently when an earlier step threw).
async function safe<T>(name: string, job: () => Promise<T>): Promise<T | { error: string }> {
  try { return await job(); } catch (e) { console.error(`cron ${name}`, e); return { error: (e as Error).message }; }
}

// Vercel Cron calls this every 15 minutes with "Authorization: Bearer $CRON_SECRET".
export const maxDuration = 300;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  // Booking requests first, so students and pros are told (the general sweep below would expire them silently).
  const outreach = await safe("outreach", async () => (await import("@/lib/outreach-mail")).runOutreach()); // runs early so slow jobs below can never starve it. Professional Outreach emails + follow-ups
  const workChecks = await safe("workChecks", async () => { const w = await import("@/lib/work-check"); await w.ensureMondayCheck(); return w.runWorkChecks(); }); // assistant work checks (2026-12-03) — before plans, so a locked-out assistant gets none
  const fieldPlans = await safe("fieldPlans", async () => (await import("@/lib/field-plan")).runFieldPlans()); // early (2026-11-30): slow jobs below once cut it off part way. Owners' assistants: daily plan, each assistant told once
  const coAreas = await safe("coAreas", async () => (await import("@/lib/co/assign")).fillAllSavedAreas()); // Campaign Outreach: saved areas fill themselves (2026-12-21)
  const passRelay = await safe("passRelay", async () => (await import("@/lib/relay")).runPassRelay()); // Gold/Platinum relay deadlines (2026-12-03)
  const growth = await safe("growth", async () => (await import("@/lib/growth/engine")).runGrowth()); // Growth Partners: commissions, reversals, payouts on the 15th, statements (2026-12-30)
  const workReports = await safe("workReports", async () => (await import("@/lib/work-day")).sendWorkReports()); // owner's daily work report (2026-12-02): every morning, for the day before
  const requestsExpired = await safe("requestsExpired", async () => (await import("@/lib/requests")).expireRequests()); // unanswered requests + accepted-but-unpaid
  const requestReminders = await safe("requestReminders", async () => (await import("@/lib/requests")).remindPendingRequests()); // one "still waiting" reminder to the pro
  const spotsReleased = await safe("spotsReleased", async () => (await import("@/lib/requests")).releaseUnactivated()); // (membership on only) no activation 7 days after a first request
  const membershipsEnded = await safe("membershipsEnded", async () => (await import("@/lib/no-membership")).endOldMemberships()); // no monthly membership: cancel old ones, no further charge
  const inactiveSpots = await safe("inactiveSpots", async () => (await import("@/lib/no-membership")).releaseInactiveSpots()); // not live 30 days after joining → warn at 23, release at 30
  const result = await safe("sweep", sweep);
  const reminders = await safe("reminders", sendReminders);
  const steppedUp = await safe("steppedUp", stepUpPrices);
  const seatsReleased = await safe("seatsReleased", releaseExpiredHolds);
  const bundlesExpired = await safe("bundlesExpired", async () => (await import("@/lib/bundles")).expireBundles()); // unbooked bundles clear after 14 days
  const verifyReminders = await safe("verifyReminders", async () => (await import("@/lib/verify-reminders")).remindUnfinishedVerification()); // 1, 3, 7 days
  const setupReminders = await safe("setupReminders", async () => (await import("@/lib/setup-reminders")).remindUnfinishedSetup()); // pros: 1, 3, 7 days
  const broadcastSent = await safe("broadcastSent", async () => (await import("@/lib/broadcasts")).sendBroadcasts()); // Broadcasts, in batches
  const campaign = await safe("campaign", async () => (await import("@/lib/campaign-cron")).runCampaign()); // launch campaign clock, reminders, rewards
  const enrollmentHolds = await safe("enrollmentHolds", async () => (await import("@/lib/enrollment-holds")).runEnrollmentHolds()); // unfinished 30 days → on hold
  const lookIndex = await safe("lookIndex", async () => (await import("@/lib/look-match")).indexPendingLooks(30_000)); // Find by photo: fingerprint new portfolio photos
  const coverageNotices = await safe("coverageNotices", async () => (await import("@/lib/demand")).notifyNewCoverage()); // first pro for a service in a city → tell the students who picked it
  const spinsExpired = await safe("spinsExpired", async () => (await import("@/lib/reward-wheel")).expireSpins()); // reward holds (wheel + scratch-off) that ran out go back
  const scratchReleased = await safe("scratchReleased", async () => (await import("@/lib/reward-wheel")).releaseUnverifiedScratch()); // scratch-off rewards on accounts that never verified go back
  const whatsNew = await safe("whatsNew", async () => (await import("@/lib/whats-new")).sendWhatsNew()); // quiet update notices in the bell (2026-12-14)
  const reviewMediaAuto = await safe("reviewMediaAuto", async () => (await import("@/lib/review-share")).autoApproveReviewMedia()); // adult clients who didn't answer about review photos (2026-12-14)
  const classSeries = await safe("classSeries", async () => (await import("@/lib/class-series")).runClassSeries()); // free class (Fluffy Ponytail): verified → 24h to sign up, released after, reminders
  const liveClasses = await safe("liveClasses", async () => (await import("@/lib/live-classes")).runLiveClasses()); // Model Call Classes: below minimum at sign-up close → cancel + credit; past → done
  const indexNow = await safe("indexNow", async () => (await import("@/lib/indexnow")).pingSitemap()); // Bing & co.: public pages, once a day
  return Response.json({ result, whatsNew, reviewMediaAuto, liveClasses, classSeries, workChecks, fieldPlans, workReports, passRelay, growth, coAreas, spinsExpired, scratchReleased, coverageNotices, enrollmentHolds, lookIndex, indexNow, reminders, steppedUp, seatsReleased, bundlesExpired, verifyReminders, setupReminders, outreach, broadcastSent, requestsExpired, requestReminders, spotsReleased, membershipsEnded, inactiveSpots, campaign });
}
