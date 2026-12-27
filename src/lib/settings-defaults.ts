// Every rule in the rules engine. The database copy (platform_settings) always wins;
// these defaults are only used for seeding and as a fallback if a row is missing.
export type SettingType = "number" | "time" | "cents" | "bool";

export type SettingDef = {
  label: string;
  group: string;
  type: SettingType;
  unit?: string;
  value: number | string | boolean;
};

export const SETTINGS: Record<string, SettingDef> = {
  "booking.advance_hours": { label: "Advance booking", group: "Booking", type: "number", unit: "hours", value: 24 },
  "booking.same_day_cutoff": { label: "Same-day cutoff", group: "Booking", type: "time", value: "12:00" },
  "booking.same_day_min_notice_hours": { label: "Minimum same-day notice", group: "Booking", type: "number", unit: "hours", value: 4 },
  "booking.request_reminder_minutes": { label: "Remind the pro about an unanswered request after", group: "Booking", type: "number", unit: "min", value: 60 },
  "booking.request_reminder_same_day_minutes": { label: "Remind sooner when the appointment is within 12 hours", group: "Booking", type: "number", unit: "min", value: 30 },
  "class.standby_days": { label: "Free classes: open model spots go to non-students on standby this many days before class", group: "Free classes", type: "number", unit: "days", value: 7 },
  "appt.grace_minutes": { label: "Late grace period", group: "Appointment", type: "number", unit: "min", value: 15 },
  "appt.checkin_radius_ft": { label: "Check-in geofence", group: "Appointment", type: "number", unit: "ft", value: 100 },
  "review.media_auto_days": { label: "Review photos show automatically after (adult clients who don't answer)", group: "Appointment", type: "number", unit: "days", value: 3 },
  "appt.messaging_days": { label: "Messaging window", group: "Appointment", type: "number", unit: "days", value: 90 },
  "appt.deposit_cents": { label: "Protected deposit", group: "Appointment", type: "cents", value: 500 },
  "cancel.cutoff_hours": { label: "Cancellation cutoff", group: "Cancellation & credits", type: "number", unit: "hours", value: 24 },
  "enforce.customer_noshow_limit": { label: "No-shows before suspension", group: "Customer enforcement", type: "number", value: 5 },
  "enforce.customer_suspension_days": { label: "Customer suspension", group: "Customer enforcement", type: "number", unit: "days", value: 90 },
  "enforce.completion_hours": { label: "Auto-complete after (hours)", group: "Customer enforcement", type: "number", unit: "hours", value: 24 },
  "enforce.fine_cents": { label: "Fine amount", group: "Professional enforcement", type: "cents", value: 5000 },
  "enforce.fine_due_days": { label: "Fine due", group: "Professional enforcement", type: "number", unit: "days", value: 7 },
  "enforce.pro_incident_limit": { label: "Incident threshold", group: "Professional enforcement", type: "number", value: 3 },
  "enforce.pro_suspension_days": { label: "Pro suspension", group: "Professional enforcement", type: "number", unit: "days", value: 30 },
  "enforce.unpaid_fine_termination_days": { label: "Unpaid fine termination", group: "Professional enforcement", type: "number", unit: "days", value: 30 },
  "growth.founding_capacity": { label: "First In capacity (paid professionals)", group: "Growth", type: "number", value: 750 },
  "growth.second_cohort_end": { label: "$20 pricing through pro #", group: "Growth", type: "number", value: 3500 },
  "partner.apply_min_bookings": { label: "Completed bookings a professional needs before they can apply to be a Nearest Partner", group: "Partner program", type: "number", value: 100 },
  "partner.pool_size": { label: "Partner pool size (pros)", group: "Growth", type: "number", value: 3500 },
  "partner.nearest_block": { label: "Pool pros whose payments go to Nearest", group: "Growth", type: "number", value: 500 },
  "growth.unfinished_registration_days": { label: "Days a professional has to accept the Terms or send their ID (and to use an invitation) before registration is put on hold", group: "Growth", type: "number", unit: "days", value: 30 },
  "growth.target_per_city": { label: "Target per city", group: "Growth", type: "number", value: 5 },
  "campaign.reward_credit_cents": { label: "Launch campaign reward — Nearest credit added when a student is approved", group: "Fees", type: "cents", value: 2000 },
  "field.popups_per_month": { label: "Field team — pop-ups to set up each month for all of Nearest (vendor events we join + our own)", group: "Field team goals", type: "number", value: 4 },
  "field.educators_total": { label: "Field team — video educators needed in all (counted when the agreement is signed AND the video is uploaded)", group: "Field team goals", type: "number", value: 4 },
  "field.min_hours": { label: "Field team — hours of real work each assistant does a day (the daily plan is built to fill them)", group: "Field team goals", type: "number", unit: "hours", value: 4 },
  "field.idle_reset_minutes": { label: "Field team — minutes with the workspace open and nothing saved before that time is thrown out", group: "Field team goals", type: "number", unit: "min", value: 60 },
  "meet.meeting_minutes": { label: "Outreach meetings — length of each meeting", group: "Outreach meetings", type: "number", unit: "min", value: 30 },
  "meet.travel_minutes": { label: "Outreach meetings — travel time needed after each meeting", group: "Outreach meetings", type: "number", unit: "min", value: 45 },
  "meet.first_time": { label: "Outreach meetings — first start time", group: "Outreach meetings", type: "time", value: "09:00" },
  "meet.last_time": { label: "Outreach meetings — last start time", group: "Outreach meetings", type: "time", value: "19:00" },
  "meet.break_start": { label: "Outreach meetings — no meetings from", group: "Outreach meetings", type: "time", value: "12:00" },
  "meet.break_end": { label: "Outreach meetings — no meetings until", group: "Outreach meetings", type: "time", value: "13:00" },
  "meet.day_off": { label: "Outreach meetings — no-travel day (0 = Sunday, 1 = Monday … 6 = Saturday)", group: "Outreach meetings", type: "number", value: 1 },
  "meet.days_ahead": { label: "Outreach meetings — how far ahead people can book", group: "Outreach meetings", type: "number", unit: "days", value: 21 },
  "meet.min_notice_hours": { label: "Outreach meetings — minimum notice before a meeting", group: "Outreach meetings", type: "number", unit: "hours", value: 3 },
  "meet.spots_per_specialty": { label: "Outreach meetings — spots per specialty in each city", group: "Outreach meetings", type: "number", value: 5 },
  "match.min_score": { label: "Find by photo — lowest match score shown (out of 10; 8 = same look with tiny differences)", group: "Find by photo", type: "number", value: 7 },
  "match.daily_searches": { label: "Find by photo — searches per student per day", group: "Find by photo", type: "number", value: 20 },
  "match.shortlist": { label: "Find by photo — closest portfolio photos checked by the AI each search (3–20)", group: "Find by photo", type: "number", value: 12 },
  "match.fallback_similarity": { label: "Find by photo — when the AI is unavailable, show only photos this similar", group: "Find by photo", type: "number", unit: "%", value: 88 },
  "shop.order_fee_cents": { label: "Partner shop — Nearest fee per order (taken from the seller's payout)", group: "Partner shop", type: "cents", value: 0 },
  "shop.max_price_cents": { label: "Partner shop — highest product price", group: "Partner shop", type: "cents", value: 50000 },
  "shop.download_limit": { label: "Partner shop — downloads allowed per digital purchase", group: "Partner shop", type: "number", value: 10 },
  "shop.download_days": { label: "Partner shop — days a download link keeps working", group: "Partner shop", type: "number", unit: "days", value: 365 },
  "fees.service_fee_cents": { label: "Nearest service fee per service (added to the price students see)", group: "Fees", type: "cents", value: 500 },
  "partner.pool_target_cents": { label: "Sales Track — shared pool each month (Nearest's earnings up to this amount are shared)", group: "Fees", type: "cents", value: 3850000 },
  "partner.monthly_estimate_cents": { label: "Sales Track — each partner's share when the shared pool is full", group: "Fees", type: "cents", value: 1280000 },
  "partner.link_per_pro_cents": { label: "Sales Track — after the pool is full, a partner earns this a month for each professional from their link who was booked that month", group: "Fees", type: "cents", value: 360 },
  "vouchers.hold_minutes": { label: "GRANTED scratch-off — minutes a revealed reward is held without an email", group: "GRANTED vouchers", type: "number", unit: "minutes", value: 60 },
  "vouchers.hold_hours": { label: "GRANTED scratch-off — hours a revealed reward is held when the student enters an email", group: "GRANTED vouchers", type: "number", unit: "hours", value: 72 },
  "vouchers.scratches_per_hour": { label: "GRANTED scratch-off — most scratch-offs per hour from one network", group: "GRANTED vouchers", type: "number", value: 20 },
  "vouchers.friend_shares": { label: "GRANTED scratch-off — friends each card holder can share with (Share with a friend link)", group: "GRANTED vouchers", type: "number", value: 3 },
  "vouchers.release_unverified_days": { label: "GRANTED scratch-off — days a student has to finish verifying before an unused reward goes back to the distributor's pool", group: "GRANTED vouchers", type: "number", unit: "days", value: 30 },
  "community.ending_soon_days": { label: "Community placements — flag a placement as ending soon this many days before a take-down day the business asked for", group: "Community placements", type: "number", unit: "days", value: 2 },
  "live.public": { label: "Nearest LIVE — show the live voting map to everyone (off = owners only)", group: "Nearest LIVE", type: "bool", value: false },
  "cards.max_total": { label: "Nearest Cards — most cards that can ever be made (all batches together)", group: "Fees", type: "number", value: 3000 },
  "cards.activate_days": { label: "Nearest Cards — days a student has to save a card to their account after it's handed out (then it goes inactive)", group: "Fees", type: "number", unit: "days", value: 30 },
  "cards.fund_per_booking_cents": { label: "Nearest Cards fund — part of the booking fee set aside from each completed booking to give back with Nearest Cards", group: "Fees", type: "cents", value: 500 },
  "outreach.paused": { label: "Pause all outreach emails", group: "Outreach", type: "bool", value: false },
  "outreach.ai_enabled": { label: "AI recruiter answers replies", group: "Outreach", type: "bool", value: true },
  "outreach.per_run": { label: "Outreach emails sent per 15 minutes (all partners)", group: "Outreach", type: "number", value: 40 },
  "outreach.follow1_days": { label: "Days before the first follow-up", group: "Outreach", type: "number", value: 3 },
  "outreach.follow2_days": { label: "Days before the second follow-up", group: "Outreach", type: "number", value: 4 },
  "growth.target_per_category": { label: "Spots per opening, per category, per city (first opening = First In)", group: "Growth", type: "number", value: 5 },
  "growth.next_entry_capacity": { label: "Next 750 — spots at the next entry rate", group: "Growth", type: "number", value: 750 },
  "growth.cap_per_category": { label: "Most spots per category, per city — only after an owner authorizes the second opening (never above 10)", group: "Growth", type: "number", value: 10 },
  "growth.market_goal": { label: "Market goal (signed-up professionals)", group: "Growth", type: "number", value: 1500 },
  "sub.termination_days": { label: "Subscription termination", group: "Growth", type: "number", unit: "days", value: 90 },
  "status.pro_registration": { label: "Professional Registration", group: "Status", type: "bool", value: true },
  "status.founding_invitations": { label: "Invitations", group: "Status", type: "bool", value: true },
  "status.student_registration": { label: "Student Registration", group: "Status", type: "bool", value: true },
  "status.bookings": { label: "Bookings", group: "Status", type: "bool", value: false },
};

/**
 * Settings only the main owner sees and changes (2026-11-06, owner rule): Nearest's money — fees, the Nearest Cards
 * fund, the partner shop fee and the Sales Track pool/estimate. Other owners and staff never see them.
 */
export function mainOwnerOnlySetting(key: string) {
  const g = SETTINGS[key]?.group;
  return g === "Fees" || g === "Partner shop" || key.startsWith("partner.") || key.startsWith("cards.") || key.startsWith("vouchers.") || key.startsWith("live.") || key.startsWith("field.") || key.startsWith("community.") || key === "growth.second_cohort_end" || key === "sub.termination_days";
}

export const STATUS_KEYS = [
  "status.pro_registration",
  "status.founding_invitations",
  "status.student_registration",
  "status.bookings",
] as const;
