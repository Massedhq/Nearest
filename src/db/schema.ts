import {
  pgTable, pgEnum, uuid, text, date, timestamp, boolean, integer, jsonb, bigserial, primaryKey, index, uniqueIndex, doublePrecision,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

export const accountType = pgEnum("account_type", ["student", "professional", "staff", "customer"]); // customer = books partners from their partner page (2026-11-09)
export const userStatus = pgEnum("user_status", ["active", "paused", "suspended", "deactivated"]);
export const studentVerification = pgEnum("student_verification", ["unverified", "pending", "manual_review", "verified", "rejected"]);
export const identityStatus = pgEnum("identity_status", ["unverified", "pending", "verified", "rejected"]);
export const cohort = pgEnum("cohort", ["FOUNDING", "SECOND", "STANDARD"]);
export const inviteStatus = pgEnum("invite_status", ["invited", "registered", "expired", "declined", "revoked"]);
export const serviceMode = pgEnum("service_mode", ["come_to_me", "travel", "both"]);
export const aslLevel = pgEnum("asl_level", ["none", "basic", "conversational", "fluent"]);
export const reviewStatus = pgEnum("review_status", ["draft", "submitted", "approved", "rejected"]);
export const credentialStatus = pgEnum("credential_status", ["pending", "verified", "rejected"]);
export const hoursKind = pgEnum("hours_kind", ["regular", "after_school"]);
export const portfolioSource = pgEnum("portfolio_source", ["upload", "instagram", "tiktok", "nearest"]);
export const modelCallStatus = pgEnum("model_call_status", ["open", "full", "cancelled", "completed"]);
export const schoolType = pgEnum("school_type", ["high_school", "college", "trade"]);
export const schoolRequestStatus = pgEnum("school_request_status", ["pending", "added", "dismissed"]);
// "requested" = every booking starts here; nothing is charged. The pro accepts → "pending_payment" (student pays to confirm) → "confirmed"
// until the pro accepts (activating their membership first), declines, or the request expires.
export const bookingStatus = pgEnum("booking_status", ["pending_payment", "confirmed", "completed", "cancelled_student", "cancelled_pro", "expired", "no_show", "requested"]);
export const incidentStatus = pgEnum("incident_status", ["open", "pro_fault", "not_substantiated"]);
export const fineStatus = pgEnum("fine_status", ["outstanding", "paid", "waived"]);
export const appealStatus = pgEnum("appeal_status", ["under_review", "upheld", "overturned"]);
export const payoutStatus = pgEnum("payout_status", ["approved", "paid"]);
export const adminRole = pgEnum("admin_role", ["OWNER", "ADMIN", "MARKETING_ADMIN", "OPERATIONS_ADMIN", "SUPPORT"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  alsoStudentAt: ts("also_student_at"), // a professional who also added a Student side — one login, two sides (2026-12-31)
  clerkUserId: text("clerk_user_id").notNull().unique(),
  accountType: accountType("account_type").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  dateOfBirth: date("date_of_birth"),
  phone: text("phone"),
  username: text("username"), // students: shown in Connections (e.g. mayaj27); unique via users_username_idx
  phoneVerifiedAt: ts("phone_verified_at"),
  email: text("email"),
  emailVerifiedAt: ts("email_verified_at"),
  status: userStatus("status").notNull().default("active"),
  repId: uuid("rep_id"), // sales rep whose link brought them (Sales Board) — never changes after sign-up
  inviteCode: text("invite_code"), // students: their "Invite friends" link code (usenearest.com/?friend=CODE)
  invitedBy: uuid("invited_by"), // students: the student whose invite link they signed up through
  referredByPartner: uuid("referred_by_partner"), // students: the owner whose share link (?ref=CODE) brought them — never changes
  smsOptInAt: ts("sms_opt_in_at"), // agreed at sign-up to receive text updates (texting isn't on yet — saved for later)
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("users_username_idx").on(t.username), uniqueIndex("users_invite_code_idx").on(t.inviteCode)]);

// County names repeat across states (Washington County…), so uniqueness is state + name — enforced in code
// (no DB constraint, so upgrades never prompt).
export const counties = pgTable("counties", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  state: text("state").notNull().default("TX"),
  market: text("market").notNull().default("DFW"),
});

// City names repeat across states (Midland, TX / Midland, MI) — unique per state, enforced in code.
export const cities = pgTable("cities", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  state: text("state").notNull().default("TX"),
  abbreviation: text("abbreviation").notNull().unique(),
  active: boolean("active").notNull().default(true),
  // When the owner opened booking in this city. Until then pros can join (card saved, no charge) and build
  // their profiles; their membership starts the day the city opens.
  bookingOpenAt: timestamp("booking_open_at", { withTimezone: true }),
});

export const cityCounties = pgTable("city_counties", {
  cityId: integer("city_id").notNull().references(() => cities.id, { onDelete: "cascade" }),
  countyId: integer("county_id").notNull().references(() => counties.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.cityId, t.countyId] })]);

export const studentProfiles = pgTable("student_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  verificationStatus: studentVerification("verification_status").notNull().default("unverified"),
  schoolId: integer("school_id"),
  graduationYear: integer("graduation_year"),
  prefersText: boolean("prefers_text").notNull().default(false),
  wantsAsl: boolean("wants_asl").notNull().default(false),
  // Sign-up steps 4–5 (optional)
  interests: text("interests").array(),
  showAccessibility: boolean("show_accessibility").notNull().default(false),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  noShowCount: integer("no_show_count").notNull().default(0),
  guardianEmail: text("guardian_email"),
  guardianConsentAt: ts("guardian_consent_at"), // required at sign-up for students 13–17 (the student's checkbox)
  // The parent or guardian's own approval, by email link. Students 13–17 can't book until it's "approved".
  guardianStatus: text("guardian_status"), // null | "pending" | "approved" | "declined"
  guardianToken: text("guardian_token"),
  guardianEmailSentAt: ts("guardian_email_sent_at"),
  guardianApprovedAt: ts("guardian_approved_at"),
  guardianName: text("guardian_name"), // the name the parent typed to sign
  guardianIp: text("guardian_ip"),
  // "I don't have my school ID with me": selfie now, then finish with the school ID or a school email code.
  selfieOnlyAt: ts("selfie_only_at"),
  verifyLaterAt: ts("verify_later_at"), // chose "finish verifying later"
  verifyReminders: integer("verify_reminders").notNull().default(0), // reminders sent to come back and finish (max 3)
  verifyRemindedAt: ts("verify_reminded_at"),
  schoolEmail: text("school_email"),
  schoolEmailVerifiedAt: ts("school_email_verified_at"), // code confirmed → temporary access until the owner approves
  schoolEmailCodeHash: text("school_email_code_hash"),
  schoolEmailCodeExpires: ts("school_email_code_expires"),
  schoolEmailCodeTries: integer("school_email_code_tries").notNull().default(0),
  bookingSuspendedUntil: ts("booking_suspended_until"),
  suspensionReason: text("suspension_reason"), // "no_shows" | "incomplete_completion" | "admin"
  // Phase 3A: manual verification
  idSubmittedAt: ts("id_submitted_at"),
  reviewNote: text("review_note"),
  // "My school does not issue student IDs": proof of current enrollment instead of a school ID.
  proofType: text("proof_type"), // null/"school_id" | "enrollment"
  enrollmentDocKind: text("enrollment_doc_kind"), // enrollment_confirmation | class_schedule | student_portal | tuition_receipt
  clearerProofRequestedAt: ts("clearer_proof_requested_at"), // admin asked for a clearer document (selfie kept)
  verifiedAt: ts("verified_at"),
  reverifyBy: date("reverify_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const schools = pgTable("schools", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  type: schoolType("type").notNull(),
  cityId: integer("city_id").notNull().references(() => cities.id),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("schools_name_city").on(t.name, t.cityId)]);

export const schoolRequests = pgTable("school_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  cityName: text("city_name").notNull(),
  type: schoolType("type").notNull(),
  status: schoolRequestStatus("status").notNull().default("pending"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// School ID + selfie for manual review. Private: only admins can open them (every view is logged),
// and both rows are deleted as soon as the student is approved or rejected.
export const studentIdDocs = pgTable("student_id_docs", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // "school_id" | "selfie" | "enrollment_proof" (image or PDF) | "gov_id" | …
  mime: text("mime").notNull(),
  dataB64: text("data_b64").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind] })]);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  contact: text("contact").notNull(),
  cityId: integer("city_id").references(() => cities.id), // optional — invitations no longer ask for a city
  category: text("category").notNull(),
  cohort: cohort("cohort").notNull().default("FOUNDING"),
  // FIRST_IN (pays $11 at sign-up) | AMBASSADOR (free, main owner only) | BOOKING_PAID (membership collected from bookings, main owner only)
  kind: text("kind").notNull().default("FIRST_IN"),
  rateCents: integer("rate_cents"), // BOOKING_PAID monthly rate (starts at $15)
  status: inviteStatus("status").notNull().default("invited"),
  expiresAt: ts("expires_at").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  registeredUserId: uuid("registered_user_id").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("invitations_status_idx").on(t.status)]);

export const professionalProfiles = pgTable("professional_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  businessName: text("business_name"),
  cohort: cohort("cohort").notNull(),
  invitationId: uuid("invitation_id").references(() => invitations.id),
  identityStatus: identityStatus("identity_status").notNull().default("unverified"),
  searchable: boolean("searchable").notNull().default(false),
  slug: text("slug"), // public booking link: usenearest.com/pro-<slug>; unique via pro_slug_idx
  listingPausedAt: ts("listing_paused_at"), // set by Nearest admins (Pause listing); hides the pro from students
  membershipPausedAt: ts("membership_paused_at"), // billing paused (by Nearest); hidden from students while paused
  membershipEndsAt: ts("membership_ends_at"), // set when a membership is cancelled at the end of the paid period
  // Entry (what they paid to join). Locked to the account — changing Nearest's enrollment phase never changes it.
  entryType: text("entry_type"), // "FIRST_IN" | "PRO_STUDENT" | "GENERAL"
  monthlyRateCents: integer("monthly_rate_cents"), // 1100 | 1600 | 2100 for the first 12 months (earlier members may have 1000)
  entryPaidAt: ts("entry_paid_at"), // registration payment succeeded — counts toward First In's 750
  entryHoldUntil: ts("entry_hold_until"), // a First In spot held while they pay
  entryCheckoutId: text("entry_checkout_id"),
  // Phase 2: profile
  bio: text("bio"),
  yearsExperience: integer("years_experience"),
  photoUrl: text("photo_url"),
  instagram: text("instagram"),
  tiktok: text("tiktok"),
  facebook: text("facebook"), // username, or "id:<number>" for profile.php?id= links
  pinterest: text("pinterest"), // username
  website: text("website"),
  showInstagram: boolean("show_instagram").notNull().default(false),
  // Phase 2: location (street address is private; never sent to students before appointment day)
  countyId: integer("county_id").references(() => counties.id),
  // The city + main category this pro joined under (picked on Join, before paying). Counts toward the
  // per-city, per-category spots: First In for the first spots, next entry after that, then a waitlist.
  slotCityId: integer("slot_city_id"),
  slotCategoryId: integer("slot_category_id"),
  // Chose "skip the waitlist" for a full city + category: joins the next 750 and can go live there anyway.
  slotBypass: boolean("slot_bypass").notNull().default(false),
  // Joined before their city opened: card saved, no charge yet. Membership starts when the city opens.
  cardSavedAt: ts("card_saved_at"),
  identityNote: text("identity_note"), // why the ID check was sent back (shown on their Subscription screen)
  // Professional Terms (incl. the membership disclosure) — proof of exactly which version they accepted.
  // Who students are booking: the professional's own name + photo (photoUrl), separate from the business name + logo.
  displayName: text("display_name"), // e.g. "Jasmine C." — falls back to first name + last initial
  // Self-reported professional status, asked ONCE for the whole account (internal analytics — never verified or shown):
  // licensed | license_pending | currently_enrolled | self_taught
  professionalStatus: text("professional_status"),
  logoUrl: text("logo_url"),
  proTermsVersion: text("pro_terms_version"),
  proTermsAcceptedAt: ts("pro_terms_accepted_at"),
  proTermsIp: text("pro_terms_ip"),
  // Launch campaign free service: "agreed" (new pros tick it at submit; earlier pros opt in from their home card) or "declined".
  campaignChoice: text("campaign_choice"),
  campaignChoiceAt: ts("campaign_choice_at"),
  // Professional Protection (self-reported only — no insurer, policy number, dates or documents are ever collected):
  // has | interested | not_now, and when interested: per_booking | annual | more_info. Null = not answered yet.
  insuranceChoice: text("insurance_choice"),
  insuranceInterest: text("insurance_interest"),
  insuranceChoiceAt: ts("insurance_choice_at"),
  // Membership activates when they accept their first booking request (not at sign-up).
  membershipActivatedAt: ts("membership_activated_at"),
  firstRequestAt: ts("first_request_at"),
  // Spot given up (profile not submitted when the city opened, or card failed for 7 days). Not counted, not shown.
  placementReleasedAt: ts("placement_released_at"),
  // 30-day spot rule (no membership): the clock starts at joining (or at reclaiming a released spot); a warning goes
  // out a week before a not-live profile's spot is released.
  spotClockAt: ts("spot_clock_at"),
  spotWarnedAt: ts("spot_warned_at"),
  // Built by Nearest: an owner/partner set this profile up for the professional (with their permission). Until they
  // claim it (set a password from the emailed link) the account has no sign-in of its own. claimTokenHash = sha256
  // of the one-time link; cleared once used.
  builtBy: uuid("built_by"),
  builtAt: ts("built_at"),
  claimTokenHash: text("claim_token_hash"),
  claimSentAt: ts("claim_sent_at"),
  claimExpiresAt: ts("claim_expires_at"),
  claimedAt: ts("claimed_at"),
  // Setup "save & finish later": half-finished services are kept as a draft; reminders after 1/3/7 days.
  servicesDraft: jsonb("services_draft"),
  setupReminders: integer("setup_reminders").notNull().default(0),
  setupRemindedAt: ts("setup_reminded_at"),
  cityId: integer("city_id").references(() => cities.id),
  zip: text("zip"),
  addressLine: text("address_line"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  serviceMode: serviceMode("service_mode"),
  travelRadiusMi: integer("travel_radius_mi"),
  addressUnit: text("address_unit"), // Apt / Suite / Unit (private, with the address)
  travelFeeCents: integer("travel_fee_cents"), // flat fee when they travel to the customer: $35–$55
  // Phase 2: communication
  languages: text("languages").array(),
  aslLevel: aslLevel("asl_level").notNull().default("none"),
  textCommunication: boolean("text_communication").notNull().default(false),
  // Phase 2: availability
  acceptsAfterSchool: boolean("accepts_after_school").notNull().default(false),
  vacationMode: boolean("vacation_mode").notNull().default(false),
  // Phase 3B: Stripe
  stripeAccountId: text("stripe_account_id"),
  payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
  stripeCustomerId: text("stripe_customer_id"),
  subscriptionId: text("subscription_id"),
  subscriptionStatus: text("subscription_status"), // trialing | active | past_due | canceled | ...
  trialEndsAt: ts("trial_ends_at"),
  currentPeriodEnd: ts("current_period_end"),
  identitySessionId: text("identity_session_id"),
  introEndsAt: ts("intro_ends_at"), // after this, Founding/early pricing steps up to standard
  priceSteppedAt: ts("price_stepped_at"),
  // Phase 5: enforcement + partner attribution
  suspendedUntil: ts("suspended_until"),
  suspensionReason: text("suspension_reason"),
  referredBy: uuid("referred_by"), // partner (admin user) who brought this pro in
  // Phase 2: review
  reviewStatus: reviewStatus("review_status").notNull().default("draft"),
  reviewNote: text("review_note"),
  submittedAt: ts("submitted_at"),
  approvedAt: ts("approved_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("pro_slug_idx").on(t.slug)]);

export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  licenseRequired: boolean("license_required").notNull().default(false),
  licenseLabel: text("license_label"),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const catalogServices = pgTable("catalog_services", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  categoryId: integer("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
}, (t) => [uniqueIndex("catalog_services_cat_name").on(t.categoryId, t.name)]);

export const proServices = pgTable("pro_services", {
  photoUrl: text("photo_url"), // optional photo of this service (their own work)
  // Optional 360° video of this service (2026-11-09): up to 60 s, MP4/MOV, uploaded to pros/<id>/look-video/. Shows "360° view" on service lists.
  videoUrl: text("video_url"),
  videoSec: doublePrecision("video_sec"),
  // Nearest service fee. priceCents = what students see and pay. proPriceCents = what the pro entered (null = saved
  // before the fee existed: no fee on those until the pro edits them). feeAdded = fee added on top (else the pro absorbs it).
  proPriceCents: integer("pro_price_cents"),
  serviceFeeCents: integer("service_fee_cents").notNull().default(0),
  feeAdded: boolean("fee_added").notNull().default(true),
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull().references(() => categories.id),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  durationMin: integer("duration_min").notNull(),
  adultsOnly: boolean("adults_only").notNull().default(false), // "18+ only" — students under 18 can't book it
  forKids: boolean("for_kids").notNull().default(false), // kids service (2026-11-09) — listed under Kids; a parent or guardian books it on the partner side
  // Optional extras on this service (e.g. "Rhinestones +$10, +15 min"): [{ id, name, priceCents, extraMin }]. The student
  // picks any when booking; the $150 student cap applies to the service + chosen add-ons together. No service fee on add-ons.
  addons: jsonb("addons").$type<{ id: string; name: string; priceCents: number; extraMin: number }[]>().notNull().default([]),
  // Partners on both sides (2026-11-09): where this service shows — "both" | "student" (student app only) | "partner"
  // (partner page only). A service whose student price is over $150 is always "partner". Non-partners are always "both".
  showOn: text("show_on").notNull().default("both"),
  // Optional partner-page price: what the pro entered for the partner side, and what partner clients pay (+ booking fee).
  // null = the partner page uses the same price as students.
  partnerProPriceCents: integer("partner_pro_price_cents"),
  partnerPriceCents: integer("partner_price_cents"),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("pro_services_user_idx").on(t.userId)]);

/**
 * Custom booking links (2026-12-12, owner): a professional makes a one-off service just for one person (name, price,
 * length, note) and sends them a private link usenearest.com/o/<token>. side "student" = booked in the student app
 * (verified students, $150 limit on the student price); side "partner" = booked through their partner page (anyone
 * with an account, partners only, no limit). One booking per link; open until expires_at. Never listed anywhere.
 */
export const customOffers = pgTable("custom_offers", {
  id: uuid("id").primaryKey().defaultRandom(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull(), // 32 hex
  side: text("side").notNull().default("student"), // student | partner
  name: text("name").notNull(),
  about: text("about"),
  forName: text("for_name"), // private label for the pro ("Jasmine — prom hair"); never shown to the client
  proPriceCents: integer("pro_price_cents").notNull(), // what the pro gets for the service
  serviceFeeCents: integer("service_fee_cents").notNull().default(0), // Nearest booking fee, added on top
  priceCents: integer("price_cents").notNull(), // what the client pays for the service (pro price + fee)
  durationMin: integer("duration_min").notNull(),
  adultsOnly: boolean("adults_only").notNull().default(false),
  status: text("status").notNull().default("open"), // open | cancelled (booked/expired are worked out from bookings + expires_at)
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("custom_offers_token_idx").on(t.token), index("custom_offers_pro_idx").on(t.proId)]);

export const proHours = pgTable("pro_hours", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: hoursKind("kind").notNull(),
  weekday: integer("weekday").notNull(), // 0 = Sunday … 6 = Saturday
  startTime: text("start_time").notNull(), // "HH:MM" America/Chicago
  endTime: text("end_time").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.weekday] })]);

export const proBlocks = pgTable("pro_blocks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  reason: text("reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("pro_blocks_user_idx").on(t.userId)]);

// "Available Today" openings. One row per open start time on a given Chicago date.
export const proOpenings = pgTable("pro_openings", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  startTime: text("start_time").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.startTime] })]);

export const portfolioItems = pgTable("portfolio_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  source: portfolioSource("source").notNull().default("upload"),
  kind: text("kind").notNull().default("image"), // "image" | "video" (videos are 15 seconds max)
  durationSec: doublePrecision("duration_sec"), // videos only, read from the file itself
  // One "look" (2026-11-09): this photo plus up to LOOK_MAX_PHOTOS − 1 more photos of the same look (front, side, back),
  // and an optional 360° video of the look (up to LOOK_VIDEO_SECONDS, read from the file). Shown in "This look".
  lookPhotos: jsonb("look_photos").$type<string[]>().notNull().default([]),
  lookVideoUrl: text("look_video_url"),
  lookVideoSec: doublePrecision("look_video_sec"),
  featured: boolean("featured").notNull().default(false),
  sort: integer("sort").notNull().default(0),
  // The service this photo shows — powers "Book this look" on the profile. Optional.
  serviceId: uuid("service_id").references(() => proServices.id, { onDelete: "set null" }),
  // Set when the pro chose to move a client's photo into their portfolio (client photos are never added automatically).
  fromBookingId: uuid("from_booking_id"),
  // Find by photo (src/lib/look-match.ts): visual fingerprints of this photo (whole photo + close-up areas), made by the
  // server from the image itself. Null until indexed (cron). look_model changes when the matching model is upgraded.
  lookVectors: text("look_vectors"),
  lookModel: text("look_model"),
  lookIndexedAt: ts("look_indexed_at"),
  lookError: text("look_error"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("portfolio_user_idx").on(t.userId)]);

export const proCredentials = pgTable("pro_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull().references(() => categories.id),
  licenseType: text("license_type").notNull(),
  licenseNumber: text("license_number").notNull(), // for "diploma": the diploma / certificate number (may be empty if a photo was sent)
  issuingState: text("issuing_state").notNull().default("Texas"),
  // "license" = state license. "diploma" = recent graduate, license pending (school + completion date + diploma photo or number).
  kind: text("kind").notNull().default("license"),
  schoolName: text("school_name"),
  completedOn: date("completed_on"),
  expiresOn: date("expires_on"),
  status: credentialStatus("status").notNull().default("pending"),
  reviewNote: text("review_note"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("pro_credentials_user_cat").on(t.userId, t.categoryId)]);

export const modelCalls = pgTable("model_calls", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").references(() => categories.id),
  serviceName: text("service_name").notNull(),
  startsAt: ts("starts_at").notNull(),
  durationMin: integer("duration_min").notNull(),
  priceCents: integer("price_cents").notNull(), // what students pay (the pro's price + Nearest's service fee)
  proPriceCents: integer("pro_price_cents"), // what the pro entered (null = published before Model Calls had the fee)
  serviceFeeCents: integer("service_fee_cents").notNull().default(0), // kept by Nearest when the booking completes
  spots: integer("spots").notNull().default(1),
  spotsTaken: integer("spots_taken").notNull().default(0),
  requirements: text("requirements").array(),
  about: text("about"), // "Additional information"
  flexible: boolean("flexible").notNull().default(false), // open time: each model picks a time from the pro's availability; startsAt = open-until
  photoUrl: text("photo_url"), // the look they're practicing (= photos[0] since 2026-11-20)
  // 2026-11-20 (owner): 1–3 inspiration photos are REQUIRED to show (src/lib/model-calls.ts); optional video ≤ 60 s.
  photos: jsonb("photos").$type<string[]>(),
  // 2026-12-23 (owner): how each photo sits on the card — { [photoUrl]: { x, y, z } } (src/lib/photo-fit.ts). Missing = whole photo.
  photoFit: jsonb("photo_fit").$type<Record<string, { x: number; y: number; z: number }>>(),
  videoUrl: text("video_url"),
  videoSec: integer("video_sec"),
  showOn: text("show_on").notNull().default("student"), // student | partner | both (partner = the public partner page)
  publicProPriceCents: integer("public_pro_price_cents"), // partner-page (public) price the pro entered — no cap
  publicPriceCents: integer("public_price_cents"), // public price shown = public pro price + service fee
  payMode: text("pay_mode").notNull().default("full"), // full | deposit (the model pays a deposit online, the rest at the appointment)
  depositProCents: integer("deposit_pro_cents"), // the pro's deposit (pay_mode deposit); online charge = deposit + service fee
  status: modelCallStatus("status").notNull().default("open"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("model_calls_user_idx").on(t.userId), index("model_calls_starts_idx").on(t.startsAt)]);

export const adminMembers = pgTable("admin_members", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  role: adminRole("role").notNull(),
  partnerCode: text("partner_code"), // unique per partner; enforced in src/lib/partner.ts (no DB constraint so upgrades never prompt)
  // Where this partner wants Sales Track payouts sent (entered by the partner in My profile).
  payoutMethod: text("payout_method"), // "Zelle" | "Cash App" | "PayPal" | "Venmo" | "Bank transfer" | "Check" | "Other"
  payoutHandle: text("payout_handle"),
  payoutNote: text("payout_note"),
  // Stripe Connect payout account (bank account or debit card, entered in Stripe's secure form — never stored here)
  stripeAccountId: text("stripe_account_id"),
  stripePayoutsEnabled: boolean("stripe_payouts_enabled").notNull().default(false),
  payoutDestination: text("payout_destination"), // display only, e.g. "Chase ••••4417" or "Visa debit ••••1234"
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// Insert-only. Never update or delete rows in this table.
export const activityLog = pgTable("activity_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("activity_log_created_idx").on(t.createdAt)]);

export const usersRelations = relations(users, ({ one }) => ({
  student: one(studentProfiles, { fields: [users.id], references: [studentProfiles.userId] }),
  professional: one(professionalProfiles, { fields: [users.id], references: [professionalProfiles.userId] }),
  admin: one(adminMembers, { fields: [users.id], references: [adminMembers.userId] }),
}));
export const studentProfilesRelations = relations(studentProfiles, ({ one }) => ({
  user: one(users, { fields: [studentProfiles.userId], references: [users.id] }),
}));
export const professionalProfilesRelations = relations(professionalProfiles, ({ one }) => ({
  user: one(users, { fields: [professionalProfiles.userId], references: [users.id] }),
}));
export const adminMembersRelations = relations(adminMembers, ({ one }) => ({
  user: one(users, { fields: [adminMembers.userId], references: [users.id] }),
}));

export type User = typeof users.$inferSelect;

export const bookings = pgTable("bookings", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: bigserial("number", { mode: "number" }).notNull(), // shown as NEA-10001…
  studentId: uuid("student_id").notNull().references(() => users.id),
  proId: uuid("pro_id").notNull().references(() => users.id),
  serviceId: uuid("service_id"),
  modelCallId: uuid("model_call_id").references(() => modelCalls.id),
  // Which door the booking came through (2026-11-09): "student" = the Nearest student app ($150 cap, students only),
  // "partner" = a partner's own page (/link/<slug>) — open to anyone, no $150 cap. Kept separate in the pro's app.
  channel: text("channel").notNull().default("student"),
  serviceName: text("service_name").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  priceCents: integer("price_cents").notNull(),
  travelFeeCents: integer("travel_fee_cents").notNull().default(0), // included in priceCents when the pro travels
  // Add-ons the student chose (snapshot at booking): included in priceCents, and their time is included in endsAt.
  addons: jsonb("addons").$type<{ id: string; name: string; priceCents: number; extraMin: number }[]>(),
  addonsCents: integer("addons_cents").notNull().default(0),
  depositCents: integer("deposit_cents").notNull(),
  creditProCents: integer("credit_pro_cents").notNull().default(0),
  creditGeneralCents: integer("credit_general_cents").notNull().default(0),
  // Student invite reward used on this booking: $5 off, funded by the professional (first booking with them only).
  inviteDiscountCents: integer("invite_discount_cents").notNull().default(0),
  // Nearest Card the student CHOSE for this booking (never automatic). card_cents is included in credit_general_cents;
  // confirmBooking adds it as credit first, so payouts, cancellations and refunds treat it like general credit.
  cardId: uuid("card_id"),
  cardCents: integer("card_cents").notNull().default(0),
  // Promotional value on this booking (Nearest Card + promotional credit such as the launch campaign reward). It only
  // ever covers the service — never the booking fee or deposit — and the professional honors it (it comes out of
  // their payout, per the Professional Terms). Credit only; no cash value.
  promoCents: integer("promo_cents").notNull().default(0),
  serviceFeeCents: integer("service_fee_cents").notNull().default(0), // Nearest's service fee in this price — kept when the booking completes
  customOfferId: uuid("custom_offer_id"), // booked through a pro's custom booking link (custom_offers, 2026-12-12)
  balanceDueCents: integer("balance_due_cents").notNull().default(0), // deposit-only Model Calls: paid to the pro at the appointment, outside Nearest
  // Launch campaign reward booking: the student pays $0; Nearest pays the pro campaign_payout_cents when it completes.
  campaignEntryId: uuid("campaign_entry_id"),
  campaignOfferId: uuid("campaign_offer_id"),
  campaignPayoutCents: integer("campaign_payout_cents").notNull().default(0),
  campaignSlotReleased: boolean("campaign_slot_released").notNull().default(false),
  inviteRewardId: uuid("invite_reward_id"),
  bundleId: uuid("bundle_id"), // booked through Bundle Me (no credits or invite rewards)
  // Booking request (pro without an active membership): card authorized at checkout, captured only on acceptance.
  isRequest: boolean("is_request").notNull().default(false),
  requestExpiresAt: ts("request_expires_at"),
  paymentIntentId: text("payment_intent_id"),
  respondedAt: ts("responded_at"),
  requestRemindedAt: ts("request_reminded_at"), // "still waiting" reminder sent to the pro (once per request)
  chargedCents: integer("charged_cents").notNull().default(0),
  status: bookingStatus("status").notNull().default("pending_payment"),
  holdExpiresAt: ts("hold_expires_at"),
  stripeCheckoutId: text("stripe_checkout_id"),
  stripeChargeId: text("stripe_charge_id"),
  stripeFeeCents: integer("stripe_fee_cents"),
  transferId: text("transfer_id"),
  // Phase 4: where it happens (snapshot at booking) and appointment-day events
  locationType: text("location_type").notNull().default("pro"), // "pro" | "student"
  locationAddress: text("location_address"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  checkedInAt: ts("checked_in_at"),
  checkinDistanceFt: integer("checkin_distance_ft"),
  checkinAccuracyFt: integer("checkin_accuracy_ft"),
  checkinPhotoUrl: text("checkin_photo_url"), // required photo at check-in (before the service)
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
  serviceConfirmedAt: ts("service_confirmed_at"),
  photoUrl: text("photo_url"),
  photoForPortfolio: boolean("photo_for_portfolio"), // the client allowed the pro to share it (with the review or in the portfolio)
  // The pro's choice for this client photo. null = private (only the pro sees it); "shown" = with the review; "removed".
  photoStatus: text("photo_status"),
  // Photos/videos the pro took that day, to show with the client's review (src/lib/review-media.ts). Shown only once the
  // client approves (or already allowed sharing): review_media_consent null | "asked" | "approved" | "declined".
  reviewMedia: jsonb("review_media").$type<{ id: string; kind: "image" | "video"; url: string; durationSec?: number; source?: "pro" | "client" }[]>().notNull().default([]),
  // The client's extra Finish uploads (2026-12-14): more photos + one video, beyond the required photo_url.
  resultMedia: jsonb("result_media").$type<{ id: string; kind: "image" | "video"; url: string; durationSec?: number }[]>().notNull().default([]),
  reviewMediaConsent: text("review_media_consent"),
  reviewMediaAskedAt: ts("review_media_asked_at"),
  noShowAt: ts("no_show_at"),
  // Phase 6: emails sent
  remind24At: ts("remind_24_at"),
  remind2At: ts("remind_2_at"),
  paidAt: ts("paid_at"),
  releasedAt: ts("released_at"),
  // Money owed to a pro who hadn't connected payouts yet — sent automatically once they do (payOwedToPro).
  payoutOwedCents: integer("payout_owed_cents").notNull().default(0),
  cancelledAt: ts("cancelled_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("bookings_pro_starts_idx").on(t.proId, t.startsAt), index("bookings_student_idx").on(t.studentId)]);

// Credit ledger. Balance = sum(amount). pro_id null = general Nearest credit usable with any professional.
export const credits = pgTable("credits", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").notNull().references(() => users.id),
  proId: uuid("pro_id").references(() => users.id),
  amountCents: integer("amount_cents").notNull(),
  reason: text("reason").notNull(),
  bookingId: uuid("booking_id").references(() => bookings.id),
  // Promotional credit (Nearest Cards, launch campaign reward): honored by the professional, covers the service only,
  // no cash value. Ordinary credit (cancellations) is the student's own money and pays the professional normally.
  promo: boolean("promo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("credits_student_idx").on(t.studentId)]);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("messages_booking_idx").on(t.bookingId, t.createdAt)]);

export const reviews = pgTable("reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id),
  studentId: uuid("student_id").notNull().references(() => users.id),
  proId: uuid("pro_id").notNull().references(() => users.id),
  rating: integer("rating").notNull(),
  body: text("body"),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("reviews_pro_idx").on(t.proId)]);

export const incidents = pgTable("incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  reporterId: uuid("reporter_id").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  details: text("details"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  accuracyFt: integer("accuracy_ft"),
  distanceFt: integer("distance_ft"),
  status: incidentStatus("status").notNull().default("open"),
  decisionNote: text("decision_note"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: ts("decided_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("incidents_status_idx").on(t.status)]);

export const fines = pgTable("fines", {
  id: uuid("id").primaryKey().defaultRandom(),
  proId: uuid("pro_id").notNull().references(() => users.id),
  bookingId: uuid("booking_id").references(() => bookings.id),
  incidentId: uuid("incident_id").references(() => incidents.id),
  amountCents: integer("amount_cents").notNull(),
  reason: text("reason").notNull(),
  status: fineStatus("status").notNull().default("outstanding"),
  dueAt: ts("due_at").notNull(),
  paidAt: ts("paid_at"),
  stripeCheckoutId: text("stripe_checkout_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("fines_pro_idx").on(t.proId)]);

export const appeals = pgTable("appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  kind: text("kind").notNull(), // "student_suspension" | "pro_fine" | "pro_suspension"
  targetId: text("target_id"),
  explanation: text("explanation").notNull(),
  status: appealStatus("status").notNull().default("under_review"),
  decisionNote: text("decision_note"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: ts("decided_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("appeals_status_idx").on(t.status)]);

// Membership payments pros actually made (from Stripe invoices). Drives MRR and partner earnings.
export const membershipPayments = pgTable("membership_payments", {
  stripeInvoiceId: text("stripe_invoice_id").primaryKey(),
  proId: uuid("pro_id").notNull().references(() => users.id),
  amountCents: integer("amount_cents").notNull(),
  paidAt: ts("paid_at").notNull(),
}, (t) => [index("membership_payments_paid_idx").on(t.paidAt)]);

export const partnerPayouts = pgTable("partner_payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => users.id),
  month: text("month").notNull(), // "YYYY-MM"
  amountCents: integer("amount_cents").notNull(),
  status: payoutStatus("status").notNull().default("approved"),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: ts("approved_at").notNull().defaultNow(),
  paidAt: ts("paid_at"),
  note: text("note"),
  transferId: text("transfer_id"),
}, (t) => [uniqueIndex("partner_payouts_partner_month").on(t.partnerId, t.month)]);

// What students searched for — powers Marketing's "searched but didn't find".
export const searchLog = pgTable("search_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  studentId: uuid("student_id").references(() => users.id, { onDelete: "set null" }),
  query: text("query"),
  filters: text("filters"),
  cityId: integer("city_id"),
  results: integer("results").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("search_log_created_idx").on(t.createdAt)]);

/** Find by photo: one row per search (the student's photo itself is never stored). */
export const lookSearches = pgTable("look_searches", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  studentId: uuid("student_id").references(() => users.id, { onDelete: "set null" }),
  categoryId: integer("category_id"),
  detected: text("detected"), // what the photo shows, in a few words ("Wispy hybrid lash set, cat-eye")
  compared: integer("compared").notNull().default(0), // portfolio photos compared
  results: integer("results").notNull().default(0), // professionals shown
  aiUsed: boolean("ai_used").notNull().default(false),
  error: text("error"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("look_searches_student_idx").on(t.studentId, t.createdAt)]);

export const favorites = pgTable("favorites", {
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.studentId, t.proId] })]);

// In-app notifications inbox (the bell). Emails mirror the important ones.
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  refId: text("ref_id"),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

// Public city checker (/locations): people who asked to hear when Nearest opens (or opens for professionals) in their
// city. Opt-in only (consent text stored). Never used for automatic marketing; owners follow up by hand.
export const locationInterest = pgTable("location_interest", {
  id: uuid("id").primaryKey().defaultRandom(),
  role: text("role").notNull(), // professional | student | parent
  name: text("name"),
  email: text("email").notNull(),
  emailNorm: text("email_norm").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  zip: text("zip"),
  cityId: integer("city_id"), // when the city is already in Nearest
  categoryId: integer("category_id"), // professionals: their main service
  status: text("status").notNull(), // what the checker showed: live | enrolling | closed | not_open
  consent: text("consent").notNull(),
  source: text("source"), // landing page / ?ref code, when known
  contactedAt: ts("contacted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("location_interest_unique_idx").on(t.emailNorm, t.role, t.city, t.state), index("location_interest_place_idx").on(t.state, t.city)]);

// Enrollment capacity: each city + category opens with 5 spots (growth.target_per_category). When they're taken,
// enrollment closes there. An owner may authorize ONE more opening of 5 for that city + category (row here) —
// never automatic, and never more than 10 in total.
export const slotOpenings = pgTable("slot_openings", {
  id: uuid("id").primaryKey().defaultRandom(),
  cityId: integer("city_id").notNull(),
  categoryId: integer("category_id").notNull(),
  authorizedBy: uuid("authorized_by").references(() => users.id, { onDelete: "set null" }),
  authorizedAt: ts("authorized_at").notNull().defaultNow(),
  note: text("note"),
}, (t) => [uniqueIndex("slot_openings_city_category_idx").on(t.cityId, t.categoryId)]);

// Phone alerts (web push): one row per phone/browser that turned alerts on. Removed when the browser says it's gone.
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSentAt: ts("last_sent_at"),
}, (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)]);

// Keys Nearest makes for itself (the phone-alert signing key). Never shown in Admin; never sent to a browser except
// the public half.
export const appKeys = pgTable("app_keys", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Atomic counters (First In seats held + paid). One row per counter.
export const entryCounters = pgTable("entry_counters", {
  key: text("key").primaryKey(),
  taken: integer("taken").notNull().default(0),
});

// $16 Professional + Student entry: the student the professional registered with their entry.
export const proStudentLinks = pgTable("pro_student_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  school: text("school"),
  status: text("status").notNull().default("pending"), // pending (not paid) | invited (paid, student emailed) | joined
  studentUserId: uuid("student_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("pro_student_links_pro_idx").on(t.proId), index("pro_student_links_email_idx").on(t.email)]);

// Automatic problem reports (error + screenshot), emailed to support@usenearest.com and kept here.
export const problemReports = pgTable("problem_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  ref: text("ref").notNull(), // short reference shown to the person, e.g. NR-7K2Q
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  accountType: text("account_type"), // student | professional | staff | signed out
  url: text("url").notNull(),
  message: text("message").notNull(),
  stack: text("stack"),
  digest: text("digest"), // server error id (matches Vercel logs)
  userAgent: text("user_agent"),
  viewport: text("viewport"),
  note: text("note"),
  screenshotB64: text("screenshot_b64"),
  emailed: boolean("emailed").notNull().default(false),
  status: text("status").notNull().default("new"), // new | resolved
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("problem_reports_created_idx").on(t.createdAt)]);

// Connections between students (Connect → accepted). Only accepted connections can share professionals.
export const connections = pgTable("connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  requesterId: uuid("requester_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  addresseeId: uuid("addressee_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"), // pending | accepted
  createdAt: ts("created_at").notNull().defaultNow(),
  respondedAt: ts("responded_at"),
}, (t) => [uniqueIndex("connections_pair_idx").on(t.requesterId, t.addresseeId), index("connections_addressee_idx").on(t.addresseeId)]);

// A professional sent from one student to a connection ("Share with a Connection").
export const proShares = pgTable("pro_shares", {
  id: uuid("id").primaryKey().defaultRandom(),
  fromId: uuid("from_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  toId: uuid("to_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("pro_shares_to_idx").on(t.toId)]);

// Pay-from-bookings memberships: what Nearest kept from each released booking toward that month's rate.
// One row per booking (never collected twice); month is Chicago time, "YYYY-MM".
export const membershipDues = pgTable("membership_dues", {
  id: uuid("id").primaryKey().defaultRandom(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  amountCents: integer("amount_cents").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("membership_dues_pro_month_idx").on(t.proId, t.month), uniqueIndex("membership_dues_booking_idx").on(t.bookingId)]);

// Sales Board (main owner only): sales reps who bring people to Nearest with their own link.
// Kept separate from partners (admin_members) and from pro invitations.
export const salesReps = pgTable("sales_reps", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercase — the rep's login must use this exact email
  code: text("code").notNull(), // their link code: usenearest.com/pro?rep=CODE
  token: text("token").notNull(), // invitation link token
  status: text("status").notNull().default("invited"), // invited | active | removed
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  inviteExpiresAt: ts("invite_expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  // Sales Ambassador Agreement — signed (checkbox + typed full name) before the account can be created.
  agreementVersion: text("agreement_version"),
  agreedAt: ts("agreed_at"),
  agreedName: text("agreed_name"),
  agreedIp: text("agreed_ip"),
  agreedUserAgent: text("agreed_user_agent"),
  // Identity check after the account is created: ID photo + live selfie, approved by the main owner.
  // not_started | pending | approved | rejected. Links only give credit, and payouts only open, once approved.
  verificationStatus: text("verification_status").notNull().default("not_started"),
  verifiedAt: ts("verified_at"),
  verificationNote: text("verification_note"), // reason shown to the rep if rejected
  // Payouts (Stripe connected account — bank or debit card). Nearest stores only a label like "Chase ••••4417".
  stripeAccountId: text("stripe_account_id"),
  payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
  payoutDestination: text("payout_destination"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("sales_reps_code_idx").on(t.code), uniqueIndex("sales_reps_token_idx").on(t.token), index("sales_reps_email_idx").on(t.email)]);

// Payments the main owner sent to sales reps through Stripe.
export const repPayouts = pgTable("rep_payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  repId: uuid("rep_id").notNull().references(() => salesReps.id, { onDelete: "cascade" }),
  amountCents: integer("amount_cents").notNull(),
  note: text("note"),
  stripeTransferId: text("stripe_transfer_id"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("rep_payouts_rep_idx").on(t.repId)]);

// Professionals waiting for a spot when their city + category is full.
export const proWaitlist = pgTable("pro_waitlist", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cityId: integer("city_id").notNull(),
  categoryId: integer("category_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("pro_waitlist_unique_idx").on(t.userId, t.cityId, t.categoryId), index("pro_waitlist_slot_idx").on(t.cityId, t.categoryId)]);

// "Invite a friend": when an invited student is verified, the inviter and the new student each get a $5 reward.
// One reward per booking (no stacking), on a student's first booking with a professional; the pro funds the $5.
// available → reserved (booking awaiting payment) → used; cancelled / expired bookings put it back to available.
export const inviteRewards = pgTable("invite_rewards", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // who can use it
  fromUserId: uuid("from_user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // the other student in the pair
  reason: text("reason").notNull(), // "inviter" | "invitee"
  amountCents: integer("amount_cents").notNull().default(500),
  status: text("status").notNull().default("available"),
  bookingId: uuid("booking_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("invite_rewards_pair_idx").on(t.userId, t.fromUserId, t.reason), index("invite_rewards_user_idx").on(t.userId, t.status)]);

// Bundle Me: a student picks several categories, a total budget and a week; Nearest suggests professionals with
// openings that week whose prices fit the budget. She saves one per category, then books each one inside that week.
// building → ready (every category saved) → booked (every saved pro booked). Unbooked bundles expire after 14 days:
// their saved pros are cleared, but the bundle row stays (status "expired") so Nearest can count usage.
export const bundles = pgTable("bundles", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  categoryIds: jsonb("category_ids").$type<number[]>().notNull(),
  budgetCents: integer("budget_cents").notNull(),
  startDate: text("start_date").notNull(), // "YYYY-MM-DD" (Chicago) — the week she needs it done
  endDate: text("end_date").notNull(),
  status: text("status").notNull().default("building"),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  completedAt: ts("completed_at"),
}, (t) => [index("bundles_student_idx").on(t.studentId), index("bundles_status_idx").on(t.status)]);

export const bundleItems = pgTable("bundle_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  bundleId: uuid("bundle_id").notNull().references(() => bundles.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").notNull().references(() => proServices.id, { onDelete: "cascade" }),
  priceCents: integer("price_cents").notNull(),
  bookingId: uuid("booking_id"),
  savedAt: ts("saved_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("bundle_items_cat_idx").on(t.bundleId, t.categoryId)]);

// A paying professional moving to a city where their category is full asks for a transfer; an owner approves it.
// payload = the new location exactly as they entered it (applied as-is on approval).
export const proTransfers = pgTable("pro_transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fromCityId: integer("from_city_id"),
  toCityId: integer("to_city_id").notNull(),
  payload: jsonb("payload").notNull(),
  note: text("note"),
  status: text("status").notNull().default("pending"), // pending | approved | denied | cancelled
  decisionNote: text("decision_note"),
  decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts("decided_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("pro_transfers_status_idx").on(t.status), index("pro_transfers_user_idx").on(t.userId)]);

// ---------- Professional Outreach (Admin) ----------
// One professional = one outreach record across Nearest (matched by normalized email / phone).
// recruiterId = the owner/partner who works this prospect; their partner code goes on every signup link.
export const prospects = pgTable("prospects", {
  id: uuid("id").primaryKey().defaultRandom(),
  recruiterId: uuid("recruiter_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  business: text("business"),
  city: text("city"),
  state: text("state"),
  cityId: integer("city_id"),
  category: text("category"),
  categoryId: integer("category_id"),
  email: text("email"),
  emailNorm: text("email_norm"),
  phone: text("phone"),
  phoneNorm: text("phone_norm"),
  source: text("source"),
  notes: text("notes"),
  // new | approved | scheduled | contacted | conversation | interested | link_sent | link_clicked | registered | profile_complete
  // | declined | no_response | opted_out | needs_review | ineligible
  status: text("status").notNull().default("approved"),
  importId: uuid("import_id"),
  registeredUserId: uuid("registered_user_id"),
  // Email outreach: which batch, how many emails sent (1 = first email, 2–3 = follow-ups), when the next one is due.
  batchId: uuid("batch_id"),
  emailsSent: integer("emails_sent").notNull().default(0),
  nextEmailAt: ts("next_email_at"),
  paused: boolean("paused").notNull().default(false),
  linkSentAt: ts("link_sent_at"),
  linkClickedAt: ts("link_clicked_at"),
  // AI recruiter: "ai" answers replies; "human" = a partner took over. reviewQuestion = what the AI couldn't answer.
  aiMode: text("ai_mode").notNull().default("ai"),
  reviewQuestion: text("review_question"),
  lastMessageAt: ts("last_message_at"),
  lastContactAt: ts("last_contact_at"),
  county: text("county"),
  socialUrl: text("social_url"), // social profile or business website
  socialNorm: text("social_norm"),
  // Lead Contributor entries (internal only). recruiterId stays the referral owner (Avy → AVY code); enteredBy is
  // who typed it in or whose invitation link it came through — never referral ownership, partner credit or pay.
  enteredBy: uuid("entered_by").references(() => users.id, { onDelete: "set null" }),
  entryMethod: text("entry_method"), // manual | invitation (contributor entries only)
  leadInviteId: uuid("lead_invite_id"),
  duplicateOf: uuid("duplicate_of"), // status "duplicate": the earlier record this one matched (its contact fields aren't normalized, so it never matches anything)
  conflictNote: text("conflict_note"), // another recruiter's attribution was found — flagged for review, never overwritten
  conflictAt: ts("conflict_at"),
  conflictReviewedAt: ts("conflict_reviewed_at"),
  conflictReviewedBy: uuid("conflict_reviewed_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("prospects_recruiter_idx").on(t.recruiterId, t.status), index("prospects_email_idx").on(t.emailNorm), index("prospects_phone_idx").on(t.phoneNorm), index("prospects_city_idx").on(t.cityId, t.categoryId), index("prospects_social_idx").on(t.socialNorm), index("prospects_entered_by_idx").on(t.enteredBy)]);

// Screenshot leads: an owner uploads screenshots of a professional's profile / business page; AI reads them into a draft
// the owner checks and fixes, then approves into a real prospect. Nothing here is contacted or counted until approved.
export const prospectDrafts = pgTable("prospect_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  recruiterId: uuid("recruiter_id").references(() => users.id, { onDelete: "set null" }), // whose prospect it becomes (the uploader)
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("review"), // review | approved | discarded
  images: jsonb("images").notNull(), // [{ url, access, mime }] — private storage, served only through the admin route
  fields: jsonb("fields").notNull(), // the editable lead details (see src/lib/screenshot-leads.ts DraftFields)
  aiNote: text("ai_note"), // what the reader wasn't sure about, or why it couldn't read the screenshots
  prospectId: uuid("prospect_id"),
  decidedBy: uuid("decided_by"),
  decidedAt: ts("decided_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("prospect_drafts_status_idx").on(t.status, t.createdAt), index("prospect_drafts_recruiter_idx").on(t.recruiterId)]);

// Lead Contributors: hired people who may ONLY add professional prospects (manually or through their invitation links).
// They are not admins and get no referral ownership, partner credit or compensation — every lead they add is
// attributed to recruiterId (Avy's existing recruiter account / AVY code), set on the server.
export const leadContributors = pgTable("lead_contributors", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercase — their login must use this exact email
  token: text("token").notNull(), // invitation to create their login
  status: text("status").notNull().default("invited"), // invited | active | removed
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  recruiterId: uuid("recruiter_id").notNull().references(() => users.id), // whose referral attribution their leads carry
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  inviteExpiresAt: ts("invite_expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  removedAt: ts("removed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("lead_contributors_user_idx").on(t.userId), index("lead_contributors_token_idx").on(t.token)]);

// A contributor's invitation link: opens a Nearest-hosted professional interest form. One submission per link.
export const leadInvites = pgTable("lead_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull(),
  contributorId: uuid("contributor_id").notNull().references(() => leadContributors.id, { onDelete: "cascade" }),
  label: text("label"), // contributor's own reminder ("Jas — nail tech at the mall"); private
  source: text("source"), // where the contributor found them
  status: text("status").notNull().default("active"), // active | submitted | revoked
  expiresAt: ts("expires_at").notNull(),
  submittedAt: ts("submitted_at"),
  prospectId: uuid("prospect_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("lead_invites_token_idx").on(t.token), index("lead_invites_contributor_idx").on(t.contributorId, t.createdAt)]);

// Everything that happens to a prospect: added, imported, emailed, replied, link clicked, registered, notes…
export const prospectEvents = pgTable("prospect_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  prospectId: uuid("prospect_id").notNull().references(() => prospects.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  detail: text("detail"),
  actorId: uuid("actor_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("prospect_events_prospect_idx").on(t.prospectId, t.createdAt)]);

// A bulk upload waiting for review: parsed rows with any issues found.
export const prospectImports = pgTable("prospect_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  recruiterId: uuid("recruiter_id").references(() => users.id, { onDelete: "set null" }),
  filename: text("filename"),
  source: text("source"),
  rows: jsonb("rows").notNull(),
  status: text("status").notNull().default("review"), // review | done
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Do not contact: opted out or asked not to be contacted. Checked before any outreach, forever.
export const outreachSuppression = pgTable("outreach_suppression", {
  id: uuid("id").primaryKey().defaultRandom(),
  emailNorm: text("email_norm"),
  phoneNorm: text("phone_norm"),
  reason: text("reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("outreach_suppression_email_idx").on(t.emailNorm), index("outreach_suppression_phone_idx").on(t.phoneNorm)]);

// Admin bell: one row per admin per notification (read state is per person).
export const adminNotifications = pgTable("admin_notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("admin_notifications_user_idx").on(t.userId, t.readAt, t.createdAt)]);

// Outreach emails the owners edit: "first" email and two follow-ups. Placeholders: {first_name} {name} {city}
// {category} {recruiter} {link} {spots_left}. One shared set for every partner.
export const outreachTemplates = pgTable("outreach_templates", {
  key: text("key").primaryKey(), // "first" | "follow1" | "follow2" | "address" (mailing address in the footer, body only)
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  updatedBy: uuid("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// A group of prospects started (or scheduled) together.
export const outreachBatches = pgTable("outreach_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  recruiterId: uuid("recruiter_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("scheduled"), // scheduled | running | paused | cancelled | done
  startAt: ts("start_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("outreach_batches_status_idx").on(t.status, t.startAt)]);

// Personal invite links in outreach emails: expire 24 hours after they're sent, credit the prospect's recruiter.
export const outreachLinks = pgTable("outreach_links", {
  token: text("token").primaryKey(),
  prospectId: uuid("prospect_id").notNull().references(() => prospects.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  clickedAt: ts("clicked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Every email in a prospect conversation: their replies (to info@usenearest.com), the AI's answers, a partner's answers.
export const prospectMessages = pgTable("prospect_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  prospectId: uuid("prospect_id").notNull().references(() => prospects.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(), // "in" | "out"
  author: text("author").notNull(), // "prospect" | "ai" | "admin"
  authorId: uuid("author_id"),
  subject: text("subject"),
  body: text("body").notNull(),
  messageId: text("message_id"), // the email's Message-ID (prevents double-processing, threads replies)
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("prospect_messages_prospect_idx").on(t.prospectId, t.createdAt), index("prospect_messages_mid_idx").on(t.messageId)]);

// Approved answers the AI recruiter may use word-for-word (added by partners, often from "Needs review").
export const outreachAnswers = pgTable("outreach_answers", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Broadcasts: one email to a chosen audience (prospects, professionals or students). Separate from recruiting —
// sending one never changes anyone's outreach status. Recipients are snapshotted when the draft is made.
export const broadcasts = pgTable("broadcasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  audience: jsonb("audience").notNull(), // { kind, ...filters } and a human label
  label: text("label").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("draft"), // draft | sending | sent | cancelled
  recipients: integer("recipients").notNull().default(0),
  sent: integer("sent").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
  sentAt: ts("sent_at"),
});

export const broadcastRecipients = pgTable("broadcast_recipients", {
  id: uuid("id").primaryKey().defaultRandom(),
  broadcastId: uuid("broadcast_id").notNull().references(() => broadcasts.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  firstName: text("first_name"),
  userId: uuid("user_id"),
  prospectId: uuid("prospect_id"),
  sentAt: ts("sent_at"),
}, (t) => [index("broadcast_recipients_todo_idx").on(t.broadcastId, t.sentAt)]);

// Taps on an ambassador's personal links, counted per day (kind = "pro" | "student").
export const repLinkClicks = pgTable("rep_link_clicks", {
  repId: uuid("rep_id").notNull().references(() => salesReps.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  day: date("day").notNull(),
  clicks: integer("clicks").notNull().default(0),
}, (t) => [uniqueIndex("rep_link_clicks_idx").on(t.repId, t.kind, t.day)]);

// ---------- Student launch campaign (elapsed-time tracking + manual evidence review) ----------
// One row per campaign. "occupied" is changed only by single atomic statements so the capacity can't be overfilled.
export const campaigns = pgTable("campaigns", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  status: text("status").notNull().default("draft"), // draft | open | paused | closed
  capacity: integer("capacity").notNull().default(750),
  occupied: integer("occupied").notNull().default(0),
  market: text("market").notNull().default("DFW"),
  bookingOpensAt: ts("booking_opens_at"),
  instructions: text("instructions"),
  terms: text("terms"),
  termsVersion: text("terms_version"),
  termsPublishedAt: ts("terms_published_at"),
  graphicUrl: text("graphic_url"),
  rewardTitle: text("reward_title"),
  rewardIncludes: text("reward_includes"),
  rewardConfirmedAt: ts("reward_confirmed_at"), // owner confirmed the reward is arranged and funded
  rewardConfirmedBy: uuid("reward_confirmed_by"),
  updatedBy: uuid("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// One enrollment per student per campaign. Status: reserved → in_progress → ready_for_review → approved → redeemed
// (also needs_correction, rejected, cancelled). The 168-hour clock starts at started_at (server time).
export const campaignEntries = pgTable("campaign_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignKey: text("campaign_key").notNull().references(() => campaigns.key),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("reserved"),
  termsVersion: text("terms_version"),
  termsAcceptedAt: ts("terms_accepted_at"),
  platform: text("platform"), // instagram | facebook | tiktok
  profileUrl: text("profile_url"),
  profileUrlNorm: text("profile_url_norm"),
  pendingProfileUrl: text("pending_profile_url"), // link change waiting for admin review
  pendingProfileReason: text("pending_profile_reason"),
  pendingProfileAt: ts("pending_profile_at"),
  reservedAt: ts("reserved_at").notNull().defaultNow(),
  fromWaitlist: boolean("from_waitlist").notNull().default(false),
  startedAt: ts("started_at"),
  completesAt: ts("completes_at"), // started_at + 168 hours
  finalProofAt: ts("final_proof_at"),
  correctionNote: text("correction_note"),
  decisionNote: text("decision_note"),
  decidedBy: uuid("decided_by"),
  approvedAt: ts("approved_at"),
  rejectedAt: ts("rejected_at"),
  cancelledAt: ts("cancelled_at"),
  placeReleased: boolean("place_released").notNull().default(false),
  rewardBookingId: uuid("reward_booking_id"),
  redeemedAt: ts("redeemed_at"),
  flags: text("flags"), // possible duplicates etc., for review
  cityId: integer("city_id"),
  countyId: integer("county_id"),
  version: integer("version").notNull().default(0), // bumped on every change; admin decisions must match it
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("campaign_entries_student_idx").on(t.campaignKey, t.studentId), index("campaign_entries_status_idx").on(t.campaignKey, t.status)]);

// Screenshots. uploaded_at is the server time; window_index 1–7 = daily windows, 8 = final proof.
export const campaignEvidence = pgTable("campaign_evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  entryId: uuid("entry_id").notNull().references(() => campaignEntries.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull(),
  kind: text("kind").notNull(), // start | daily | final
  windowIndex: integer("window_index").notNull(),
  storageUrl: text("storage_url").notNull(), // never sent to the browser — served only through /api/campaign/evidence/[id]
  storageAccess: text("storage_access").notNull().default("private"),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull(),
  uploadedAt: ts("uploaded_at").notNull().defaultNow(),
}, (t) => [index("campaign_evidence_entry_idx").on(t.entryId, t.uploadedAt)]);

// An admin looked at the student's social profile directly.
export const campaignChecks = pgTable("campaign_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  entryId: uuid("entry_id").notNull().references(() => campaignEntries.id, { onDelete: "cascade" }),
  adminId: uuid("admin_id").references(() => users.id, { onDelete: "set null" }),
  pictureVisible: boolean("picture_visible"), // null = couldn't view the profile
  notes: text("notes"),
  checkedAt: ts("checked_at").notNull().defaultNow(),
});

// Everything that happened to an entry (who, what, when) — never edited.
export const campaignEvents = pgTable("campaign_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  entryId: uuid("entry_id").notNull().references(() => campaignEntries.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  kind: text("kind").notNull(),
  detail: text("detail"),
  at: ts("at").notNull().defaultNow(),
}, (t) => [index("campaign_events_entry_idx").on(t.entryId, t.at)]);

export const campaignWaitlist = pgTable("campaign_waitlist", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignKey: text("campaign_key").notNull(),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("waiting"), // waiting | placed | removed
  joinedAt: ts("joined_at").notNull().defaultNow(),
  placedAt: ts("placed_at"),
}, (t) => [uniqueIndex("campaign_waitlist_student_idx").on(t.campaignKey, t.studentId)]);

// Idempotency for campaign emails + notifications: a key is sent once, ever.
export const campaignNotices = pgTable("campaign_notices", {
  key: text("key").primaryKey(),
  userId: uuid("user_id"),
  sentAt: ts("sent_at").notNull().defaultNow(),
});

// Free-service rewards: one row per participating professional — the service they chose (listed at $25+) and how many
// free appointments they give. payout_cents is 0 (the professional gives the service free); confirmed_by = the professional.
export const campaignOffers = pgTable("campaign_offers", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignKey: text("campaign_key").notNull(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").notNull(),
  payoutCents: integer("payout_cents").notNull(),
  slotsTotal: integer("slots_total").notNull(),
  slotsUsed: integer("slots_used").notNull().default(0),
  agreementNote: text("agreement_note"),
  confirmedBy: uuid("confirmed_by"),
  confirmedAt: ts("confirmed_at"),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ---------- Supporter (educator) endorsements — separate from student reviews and pro ratings ----------
// Invitations an admin creates and shares themselves (copy link). One submission per invitation.
export const supporterInvites = pgTable("supporter_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull(), // random, unguessable; the admin copies the link
  label: text("label"), // who it's for (admin note)
  status: text("status").notNull().default("invited"), // invited | submitted | revoked
  expiresAt: ts("expires_at").notNull(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  usedAt: ts("used_at"),
  supporterId: uuid("supporter_id"),
}, (t) => [uniqueIndex("supporter_invites_token_idx").on(t.token)]);

// A supporter's submission. statement_original is never changed; corrections and approved revisions go to other columns.
export const supporters = pgTable("supporters", {
  id: uuid("id").primaryKey().defaultRandom(),
  inviteId: uuid("invite_id").notNull(),
  status: text("status").notNull().default("submitted"), // submitted | needs_correction | approved | published | declined | withdrawn
  manageTokenHash: text("manage_token_hash").notNull(), // sha256 of the private management link token
  name: text("name").notNull(),
  email: text("email").notNull(), // private — never shown publicly
  title: text("title").notNull(),
  organization: text("organization").notNull(), // "" when not affiliated
  affiliationStatus: text("affiliation_status").notNull().default("current"), // current | former | none
  portraitUrl: text("portrait_url"), // Blob reference; served only through /api/supporters/portrait/[id]
  portraitAccess: text("portrait_access"), // private | public
  statementOriginal: text("statement_original").notNull(),
  statementCurrent: text("statement_current").notNull(), // the supporter's own latest wording (after their corrections)
  statementProposed: text("statement_proposed"), // admin's suggested wording — needs the supporter's approval
  statementProposedAt: ts("statement_proposed_at"),
  statementPublished: text("statement_published"), // exactly what's shown publicly
  rating: integer("rating"), // the supporter's own 1–5 star rating of Nearest
  benefitCurrent: text("benefit_current"), // "How could Nearest benefit students and parents?" in their own words
  benefitPublished: text("benefit_published"),
  experience: text("experience").notNull(), // walkthrough | website | platform_use | other
  experienceOther: text("experience_other"),
  endorsementType: text("endorsement_type").notNull(), // personal | organizational
  orgAuthorityNote: text("org_authority_note"), // their role / how they're authorized (organizational only)
  orgAuthorityConfirmed: boolean("org_authority_confirmed").notNull().default(false), // supporter confirmed authorization
  orgAuthorityReviewedBy: uuid("org_authority_reviewed_by"), // admin confirmed it on approval
  relationships: text("relationships").array(), // compensation | benefit | employment | other (empty = none)
  relationshipNote: text("relationship_note"),
  permStatement: boolean("perm_statement").notNull().default(false),
  permName: boolean("perm_name").notNull().default(false), // name + title
  permPortrait: boolean("perm_portrait").notNull().default(false),
  permAffiliation: boolean("perm_affiliation").notNull().default(false),
  confirmHonest: boolean("confirm_honest").notNull().default(false),
  confirmPhoto: boolean("confirm_photo").notNull().default(false),
  adminNote: text("admin_note"), // correction request / decline reason shown to the supporter on the management page
  submittedAt: ts("submitted_at").notNull().defaultNow(),
  approvedAt: ts("approved_at"),
  approvedBy: uuid("approved_by"),
  publishedAt: ts("published_at"),
  withdrawnAt: ts("withdrawn_at"),
  sort: integer("sort").notNull().default(0),
  version: integer("version").notNull().default(1),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("supporters_status_idx").on(t.status)]);

// Everything that happened to a supporter record (submission, corrections, permission changes, admin decisions).
export const supporterEvents = pgTable("supporter_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  supporterId: uuid("supporter_id").notNull().references(() => supporters.id, { onDelete: "cascade" }),
  actor: text("actor").notNull(), // supporter | admin
  actorId: uuid("actor_id"),
  kind: text("kind").notNull(),
  detail: jsonb("detail"),
  at: ts("at").notNull().defaultNow(),
}, (t) => [index("supporter_events_idx").on(t.supporterId, t.at)]);

// ---------- Enrollment holds (2026-10-23) ----------
// Professionals who never finished registering within 30 days — no Professional Terms accepted, no ID sent, never
// submitted — and invitations / registration links never used in 30 days. Nothing is deleted: the account and all its
// information stay; a "held" row blocks registration with the enrollment-closed message until an owner releases it.
// kind: "account" (users.id in user_id) | "invitation" (invitations.id) | "outreach" (prospects.id). One row per subject.
export const enrollmentHolds = pgTable("enrollment_holds", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(),
  subjectId: text("subject_id").notNull(), // users.id | invitations.id | prospects.id
  userId: uuid("user_id"),
  email: text("email"), // normalized, so a fresh sign-up with the same email is held too
  name: text("name"),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("held"), // held | released
  heldAt: ts("held_at").notNull().defaultNow(),
  releasedAt: ts("released_at"),
  releasedBy: uuid("released_by"),
  releaseNote: text("release_note"),
  attempts: integer("attempts").notNull().default(0),
  lastAttemptAt: ts("last_attempt_at"),
}, (t) => [uniqueIndex("enrollment_holds_subject_idx").on(t.kind, t.subjectId), index("enrollment_holds_email_idx").on(t.email), index("enrollment_holds_user_idx").on(t.userId), index("enrollment_holds_status_idx").on(t.status)]);

// Every time a held professional tries to come back (sign in, open setup, register again, use the invitation).
export const enrollmentHoldAttempts = pgTable("enrollment_hold_attempts", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  holdId: uuid("hold_id").notNull().references(() => enrollmentHolds.id, { onDelete: "cascade" }),
  action: text("action").notNull(), // signed_in | registration | invitation | claim_link
  detail: text("detail"),
  at: ts("at").notNull().defaultNow(),
}, (t) => [index("enrollment_hold_attempts_idx").on(t.holdId, t.at)]);

// ---------------------------------------------------------------------------------------------------------------
// Meet the Director of Outreach (/meet): professionals book a 30-minute in-person meeting. src/lib/meet.ts
// ---------------------------------------------------------------------------------------------------------------

/** Starbucks locations professionals may pick as a meet-up spot — entered by the owner per city (Admin → Outreach meetings). */
export const meetSpots = pgTable("meet_spots", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  city: text("city").notNull(), // one of MEET_CITIES
  name: text("name").notNull(), // "Starbucks · Stonebriar Centre"
  address: text("address").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("meet_spots_city_idx").on(t.city)]);

export const outreachMeetings = pgTable("outreach_meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  city: text("city").notNull(),
  specialty: text("specialty").notNull(), // nails | lashes | hair | barber
  proStatus: text("pro_status").notNull(), // licensed | in_school | self_taught
  homeBased: boolean("home_based").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  locationType: text("location_type").notNull(), // their_place | starbucks
  address: text("address"), // their place only — private, owner-only
  suite: text("suite"),
  zip: text("zip"),
  locationNotes: text("location_notes"),
  spotId: integer("spot_id"),
  spotLabel: text("spot_label"), // copy of the Starbucks name + address at booking time
  legalFirst: text("legal_first").notNull(),
  legalLast: text("legal_last").notNull(),
  businessName: text("business_name"),
  phone: text("phone").notNull(),
  phoneNorm: text("phone_norm").notNull(),
  email: text("email").notNull(),
  photo: text("photo").notNull(), // private Blob URL — served only to owners
  photoAccess: text("photo_access").notNull().default("private"),
  friendFirst: text("friend_first"),
  friendLast: text("friend_last"),
  friendSpecialty: text("friend_specialty"),
  friendStatus: text("friend_status"),
  friendContact: text("friend_contact"),
  friendPhoto: text("friend_photo"),
  friendPhotoAccess: text("friend_photo_access"),
  state: text("state").notNull().default("booked"), // booked | showed | no_show | cancelled
  stateAt: ts("state_at"),
  stateBy: uuid("state_by"),
  agreedAt: ts("agreed_at").notNull(), // "can't be changed / missed = can't book again"
  ip: text("ip"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("outreach_meetings_starts_idx").on(t.startsAt), index("outreach_meetings_email_idx").on(t.email), index("outreach_meetings_phone_idx").on(t.phoneNorm)]);

// ─── Nearest Partner pages (link-in-bio + booking for beauty educators/influencers) ──────────────────────────────
// Separate from Sales Track partners (partner codes) and sales reps. A creator applies at /partners; an owner approves;
// the professional account with the same email then gets a link page at usenearest.com/link/<slug>.
export type PartnerLinkItem = { id: string; title: string; url: string; note?: string };
export type PartnerVideoItem = { id: string; title: string; url: string };

export const partnerApplications = pgTable("partner_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercased
  instagram: text("instagram"),
  city: text("city"),
  state: text("state"),
  specialty: text("specialty"),
  about: text("about"), // what they teach / share with their followers
  status: text("status").notNull().default("new"), // new | approved | declined
  note: text("note"), // owner's note (sent with a decline)
  decidedAt: ts("decided_at"),
  decidedBy: uuid("decided_by"),
  ip: text("ip"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("partner_applications_email_idx").on(t.email), index("partner_applications_status_idx").on(t.status)]);

export const partnerPages = pgTable("partner_pages", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), // the professional
  applicationId: uuid("application_id"),
  headline: text("headline"), // short line under their name, e.g. "Beauty educator · Brows & lashes"
  links: jsonb("links").$type<PartnerLinkItem[]>().notNull().default([]), // shop, Amazon, course…
  videos: jsonb("videos").$type<PartnerVideoItem[]>().notNull().default([]), // "Learn with me"
  topServiceIds: jsonb("top_service_ids").$type<string[]>().notNull().default([]), // up to 4 services shown on the page
  published: boolean("published").notNull().default(false),
  publishedAt: ts("published_at"),
  pausedAt: ts("paused_at"), // owner paused the page
  pausedBy: uuid("paused_by"),
  approvedAt: ts("approved_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  // Partners an owner added and built (Admin → Partner pages → Add a partner). handoff = which link they were sent:
  // setup (they set up everything) | finish (owner started, they finish) | approve (owner finished, they review + approve).
  addedBy: uuid("added_by"),
  handoff: text("handoff"),
  handoffSentAt: ts("handoff_sent_at"),
  partnerApprovedAt: ts("partner_approved_at"), // they approved the page Nearest built for them
  // false = partner only: never listed to students in the Nearest student app (2026-11-09). Their partner page still books.
  studentSide: boolean("student_side").notNull().default(true),
  // Name on the partner page (2026-11-09): false = their own display name; true = the alias below (a nickname or brand name).
  useAlias: boolean("use_alias").notNull().default(false),
  alias: text("alias"),
});

// ─── Partner shop: digital downloads + physical products sold from a partner page ─────────────────────────────────
// Buyers check out with Stripe (no Nearest account needed). Money is charged by Nearest and sent to the seller's
// payout account: digital orders right after payment, physical orders when the seller marks them shipped.
export const partnerProducts = pgTable("partner_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // the seller (a partner)
  kind: text("kind").notNull(), // digital | physical
  title: text("title").notNull(),
  description: text("description"),
  priceCents: integer("price_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull().default(0), // physical: flat shipping per order
  stock: integer("stock"), // physical: null = no limit
  photoUrl: text("photo_url"), // public product photo
  fileUrl: text("file_url"), // digital: the download (never sent to a browser — served by /api/shop/download)
  fileAccess: text("file_access"), // private | public (unlisted)
  fileName: text("file_name"),
  fileSize: integer("file_size"),
  active: boolean("active").notNull().default(true),
  archivedAt: ts("archived_at"),
  sort: integer("sort").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("partner_products_user_idx").on(t.userId)]);

export const partnerOrders = pgTable("partner_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: bigserial("number", { mode: "number" }),
  productId: uuid("product_id").notNull().references(() => partnerProducts.id),
  sellerId: uuid("seller_id").notNull().references(() => users.id),
  kind: text("kind").notNull(), // digital | physical (copied from the product)
  title: text("title").notNull(), // product title at purchase
  qty: integer("qty").notNull().default(1),
  unitCents: integer("unit_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull().default(0), // what the buyer paid
  feeCents: integer("fee_cents").notNull().default(0), // Nearest's order fee
  stripeFeeCents: integer("stripe_fee_cents").notNull().default(0), // card processing (paid from the seller's side)
  status: text("status").notNull().default("pending"), // pending | paid | shipped | refunded | expired
  buyerEmail: text("buyer_email"),
  buyerName: text("buyer_name"),
  shipTo: jsonb("ship_to").$type<{ name?: string; line1?: string; line2?: string; city?: string; state?: string; postal?: string; country?: string } | null>(),
  stripeSessionId: text("stripe_session_id"),
  stripeChargeId: text("stripe_charge_id"),
  downloadTokenHash: text("download_token_hash"),
  downloads: integer("downloads").notNull().default(0),
  carrier: text("carrier"),
  tracking: text("tracking"),
  payoutStatus: text("payout_status").notNull().default("none"), // none | waiting (held until shipped) | owed (no payout account yet) | sent
  payoutCents: integer("payout_cents").notNull().default(0),
  transferId: text("transfer_id"),
  paidAt: ts("paid_at"),
  shippedAt: ts("shipped_at"),
  refundedAt: ts("refunded_at"),
  refundedBy: uuid("refunded_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("partner_orders_seller_idx").on(t.sellerId), index("partner_orders_session_idx").on(t.stripeSessionId)]);


// ── Nearest Cards (2026-11-02): printed promotional cards students add to their account (Account → Cards & activations).
// Discount cards: 16-digit number + 3-digit code, $10–$30. Free cards: 16-digit number + 4-digit code, cover a service up to the batch amount.
// Adding a card turns it into general Nearest credit (applied automatically at checkout). Owners create batches in Admin → Nearest Cards.
export const nearestCardBatches = pgTable("nearest_card_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // discount | free
  amountCents: integer("amount_cents").notNull(),
  count: integer("count").notNull(),
  validThru: ts("valid_thru").notNull(), // last moment the card can be added (end of the printed month, Central time)
  status: text("status").notNull().default("active"), // active | off | discarded
  // When the cards were handed out. A card not saved to an account within cards.activate_days (30) of this goes inactive.
  // null on older batches = counted from created_at.
  handedOutAt: ts("handed_out_at"),
  discardedAt: ts("discarded_at"),
  // Nearest GRANTED Certificate Voucher campaigns (2026-11-11): ONE shared 16-digit number + code printed on every voucher
  // of this distributor × type. Each student who activates it gets their own nearest_cards row (shared = true).
  sharedNumber: text("shared_number"),
  sharedCode: text("shared_code"),
  distributorId: uuid("distributor_id").references(() => users.id), // Avy / Kisses / Lakeesha (owner accounts)
  // Voucher Distribution Management (2026-11-12): new campaigns start as a draft (main owner saves, reviews, publishes).
  // Older campaigns are false = already published. A draft can't be activated and its distributor doesn't see it.
  draft: boolean("draft").notNull().default(false),
  // Unique student claims so far — the per-campaign limit is `count` (900 discount / 100 free per distributor). Raised
  // atomically in activateVoucher (src/lib/vouchers.ts) so concurrent claims can't pass the limit.
  claimed: integer("claimed").notNull().default(0),
  // Online GRANTED reward wheel (2026-11-13): channel "digital" = one wheel segment of an online campaign (no shared
  // number — each student gets their own card when the reward is assigned). claimed counts held + assigned rewards.
  channel: text("channel").notNull().default("physical"),
  onlineCampaignId: uuid("online_campaign_id"),
  weight: integer("weight").notNull().default(0), // wheel odds (relative); 0 = not on the wheel
  // GRANTED scratch-off (2026-11-14): one universal printed card. Every distributor's cards carry the SAME 16-digit number
  // and the distributor's own 4-digit code. A distributor's pool = their scratch rows on that number + code (one discount
  // row, one free row, e.g. 900 / 100); the reward is picked on screen with odds = what's left, so totals land exactly.
  scratch: boolean("scratch").notNull().default(false),
  // Community placements + Parent Gift Referral (2026-12-01): "poster" = a distributor's poster discount (own 16-digit
  // number, code 777); "gift" = the main owner's Parent Gift Referral free service (own number, 4-digit code). Null = the
  // regular GRANTED cards / voucher certificates. Separate inventories — never mixed with the card pools.
  purpose: text("purpose"),
  // GRANTED Gold pass-along cards (2026-12-01, purpose "gold"): each physical card is one row — its own number, code,
  // claim limit (count) and status (active | paused | stopped | maxed; draft = not on yet). pass_code = the card's QR id
  // (/gc/<pass_code>, random, never the number or code); pass_opens = scans.
  passCampaignId: uuid("pass_campaign_id"), passLabel: text("pass_label"), passCode: text("pass_code"), passOpens: integer("pass_opens").notNull().default(0),
  // Gold / Platinum relay (2026-12-03): the pickup the card is waiting at, the launch city, and replacement links.
  passPickupId: uuid("pass_pickup_id"), passLaunchCity: text("pass_launch_city"), passReplaces: uuid("pass_replaces"), passReplacedBy: uuid("pass_replaced_by"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("nearest_card_batches_pass_code_idx").on(t.passCode)]);

// Places Nearest gives Nearest Cards to (youth programs, community centers, churches, charities, shelters…). Any owner can
// add a place and assign cards to it; students see places that still have cards (src/lib/card-places.ts).
export const cardPlaces = pgTable("card_places", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("other"), // youth_program | community_center | church | charity | shelter | other
  cityId: integer("city_id").references(() => cities.id),
  address: text("address"), // optional, shown to students so they can find the place
  notes: text("notes"), // internal only (contact person, hours…)
  active: boolean("active").notNull().default(true),
  // GRANTED voucher organizations (2026-11-12): one row per physical location. location_key = name|street|zip (lowercase)
  // stops the same location twice while separate branches stay separate.
  street: text("street"),
  state: text("state"),
  zip: text("zip"),
  contactName: text("contact_name"),
  contact: text("contact"), // phone or email — owners only, never shown to students
  locationKey: text("location_key"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  // Field team assignment (2026-11-23): only the assigned person works an organization; they can release it to a
  // teammate or to anyone (open_to_claim). shared = the whole team can see it (the adder chooses when adding).
  assignedTo: uuid("assigned_to").references(() => users.id),
  openToClaim: boolean("open_to_claim").notNull().default(false),
  shared: boolean("shared").notNull().default(true),
  // One-screen organization record (2026-11-25): who we spoke to is contact_name/contact; plus the program manager, who
  // takes the card drop-off, whether they want more info in person, and how many cards they asked for. notes = internal.
  programManager: text("program_manager"),
  programManagerContact: text("program_manager_contact"),
  dropoffTo: text("dropoff_to"),
  dropoffContact: text("dropoff_contact"),
  spokeToTitle: text("spoke_to_title"),
  wantsInfo: text("wants_info"), // yes | no | null
  cardsWanted: integer("cards_wanted"),
}, (t) => [uniqueIndex("card_places_location_idx").on(t.locationKey)]);

export const nearestCards = pgTable("nearest_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id").notNull().references(() => nearestCardBatches.id),
  number: text("number").notNull(), // 16 digits, no spaces
  code: text("code").notNull(), // 3 digits (discount) or 4 digits (free)
  status: text("status").notNull().default("issued"), // issued | activated | off | locked | discarded
  failedAttempts: integer("failed_attempts").notNull().default(0),
  studentId: uuid("student_id").references(() => users.id),
  activatedAt: ts("activated_at"),
  creditId: uuid("credit_id"),
  usedBookingId: uuid("used_booking_id"),
  printSeq: integer("print_seq"), // the card's row (#) in its batch's printer file — used to assign a stack of cards to a place
  placeId: uuid("place_id"), // the place this card was given to (card_places)
  assignedAt: ts("assigned_at"),
  assignedBy: uuid("assigned_by"),
  // true = one student's activation of a GRANTED voucher campaign (number/code shared by every voucher in the campaign)
  shared: boolean("shared").notNull().default(false),
  // GRANTED activation attribution (student-reported, from their vote): the organization they picked, or what they typed,
  // the distributor's assignment it matched, and matched | unmatched (for review) | none (no source given).
  sourcePlaceId: uuid("source_place_id"),
  sourceText: text("source_text"),
  distributionId: uuid("distribution_id"),
  sourceMatch: text("source_match"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("nearest_cards_place_idx").on(t.placeId), uniqueIndex("nearest_cards_number_idx").on(t.number).where(sql`shared = false`), uniqueIndex("nearest_cards_campaign_student_idx").on(t.batchId, t.studentId).where(sql`shared = true`), index("nearest_cards_batch_idx").on(t.batchId), index("nearest_cards_student_idx").on(t.studentId)]);

// "YOUR CITY. YOUR CHOICE." votes from the /card voucher flow (2026-11-11). Recorded BEFORE an account exists (anonymous
// session cookie nearest_vote); linked to the student when they sign up or sign in. One row per session — voting again
// updates it. No name, email or address.
export const studentVotes = pgTable("student_votes", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id").notNull(),
  state: text("state").notNull(),
  cityId: integer("city_id").references(() => cities.id), // city of residence
  schoolId: integer("school_id").references(() => schools.id),
  schoolOther: text("school_other"), // typed when their school isn't listed
  categories: text("categories").array().notNull(),
  userId: uuid("user_id").references(() => users.id),
  linkedAt: ts("linked_at"),
  pendingBatchId: uuid("pending_batch_id"), // voucher campaign entered on the thank-you screen, activated once they have an account
  // physical = /card (printed voucher) | tap | friend (share link) | online = /vote (ads, the reward wheel). platform = facebook | instagram | google | other | direct.
  channel: text("channel").notNull().default("physical"),
  platform: text("platform"),
  adVisitId: uuid("ad_visit_id"),
  // Where they got the card — asked right AFTER the number + code (saveVoucherSource): org = one of that distributor's locations (source_place_id), distributor = "<Name> gave it to me directly", other = not listed, someone = a person (older votes).
  sourceKind: text("source_kind"), // org | other | someone (older votes) | distributor ("<Name> gave it to me directly") | tap (owner's tap link — tapUserId) | friend (a student's share link — sharedByVoteId)
  tapUserId: uuid("tap_user_id").references(() => users.id), // GRANTED tap link (2026-11-14): whose tap card opened this vote
  // Community placement QR (2026-12-01, channel "poster") and Parent Gift Referral QR (channel "gift") that opened this vote.
  dropoffId: uuid("dropoff_id"),
  giftLinkId: uuid("gift_link_id"),
  passCardId: uuid("pass_card_id"), // GRANTED Gold card (nearest_card_batches row) that opened this vote (channel "gold")
  // Share with a friend (2026-11-29): the card holder's own share code (/f/<code>) and, on a friend's vote, whose share link brought them.
  shareCode: text("share_code"),
  sharedByVoteId: uuid("shared_by_vote_id"),
  shareBatchId: uuid("share_batch_id"), // the card/voucher the share link gives out (scratch pool row or voucher certificate)
  sourcePlaceId: uuid("source_place_id"),
  sourceText: text("source_text"),
  voucherTries: integer("voucher_tries").notNull().default(0),
  voucherTriedAt: ts("voucher_tried_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("student_votes_session_idx").on(t.sessionId), uniqueIndex("student_votes_share_code_idx").on(t.shareCode), index("student_votes_shared_by_idx").on(t.sharedByVoteId), index("student_votes_user_idx").on(t.userId), index("student_votes_city_idx").on(t.cityId)]);

// A distributor's assignment of vouchers from one of their campaigns to one organization location (card_places).
// quantity = assigned; delivered = physically handed over. Status planned | assigned | delivered | completed | cancelled.
// Rows logged before 2026-11-12 were handouts (status delivered, delivered null = quantity). Never deleted — changes go to
// voucher_distribution_events. A second delivery to the same place is its own row.
export const voucherDistributions = pgTable("voucher_distributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id").notNull().references(() => nearestCardBatches.id),
  placeId: uuid("place_id").references(() => cardPlaces.id),
  quantity: integer("quantity").notNull(),
  delivered: integer("delivered"),
  status: text("status").notNull().default("delivered"),
  distributedAt: ts("distributed_at").notNull(), // delivered or scheduled date
  notes: text("notes"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  // Asked for by an owner's assistant (2026-11-22): status planned until the owner approves (→ assigned) or declines (→ cancelled).
  requestedBy: uuid("requested_by"),
  approvedBy: uuid("approved_by"),
  approvedAt: ts("approved_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at"),
}, (t) => [index("voucher_distributions_batch_idx").on(t.batchId), index("voucher_distributions_place_idx").on(t.placeId)]);

// History of every voucher assignment change (created, edited, delivered, cancelled). Never updated or deleted.
export const voucherDistributionEvents = pgTable("voucher_distribution_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  distributionId: uuid("distribution_id").notNull().references(() => voucherDistributions.id),
  actorId: uuid("actor_id").notNull().references(() => users.id),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("voucher_distribution_events_dist_idx").on(t.distributionId)]);

export const nearestCardAttempts = pgTable("nearest_card_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  last4: text("last4"),
  ok: boolean("ok").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("nearest_card_attempts_user_idx").on(t.userId, t.createdAt)]);

// Nearest Cards fund: the share of the booking fee set aside from each completed booking (cards.fund_per_booking_cents,
// never more than that booking's fee). One row per booking. Cards used on paid bookings are taken out of it.
export const nearestCardFund = pgTable("nearest_card_fund", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("nearest_card_fund_booking_idx").on(t.bookingId)]);

// Learn at Nearest (COMING SOON — professionals only). Classes an owner uploads under a written license from the
// educator. Video and cover are stored private and only ever served through /api/learn/[id]/video|cover to signed-in
// professionals and admins inside the app — never a public link.
export const learnClasses = pgTable("learn_classes", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  educatorName: text("educator_name").notNull(), // credited on the class
  educatorLink: text("educator_link"), // their Instagram/TikTok/website
  description: text("description"),
  category: text("category"), // e.g. Hair Styling
  priceCents: integer("price_cents"), // what a professional will pay for 30 days of access (integer cents)
  coverUrl: text("cover_url"),
  coverAccess: text("cover_access"), // private | public (unlisted fallback)
  videoUrl: text("video_url"),
  videoAccess: text("video_access"),
  videoName: text("video_name"),
  videoSize: doublePrecision("video_size"), // bytes
  // The owner confirmed a written agreement with the educator to host and sell this class (required to publish).
  licenseConfirmedAt: ts("license_confirmed_at"),
  status: text("status").notNull().default("draft"), // draft | published | hidden
  sort: integer("sort").notNull().default(0),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("learn_classes_status_idx").on(t.status)]);

// Student demand: one row per city + service category the first time a professional goes live there, so students who
// picked that interest are told once ("A lash tech is now booking in Lewisville"). src/lib/demand.ts.
export const coverageNotices = pgTable("coverage_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  cityId: integer("city_id").notNull(),
  category: text("category").notNull(),
  studentsNotified: integer("students_notified").notNull().default(0),
  silent: boolean("silent").notNull().default(false), // recorded when this started (already covered) — nobody notified
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("coverage_notices_city_cat_idx").on(t.cityId, t.category)]);

// ── Online GRANTED reward wheel + ad attribution (2026-11-13) ─────────────────────────────────────────────────────────
// An online campaign: dates, eligibility, hold times and the wheel. Its segments are nearest_card_batches rows with
// channel "digital" (kind, amount, count = inventory, weight = odds). Free service is capped at 100 across every online
// campaign, ever (ONLINE_FREE_MAX in src/lib/reward-wheel.ts).
export const onlineCampaigns = pgTable("online_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  status: text("status").notNull().default("draft"), // draft | live | paused | ended
  startsAt: ts("starts_at"),
  endsAt: ts("ends_at"),
  states: text("states").array().notNull().default(sql`ARRAY['TX']::text[]`), // where voters must live
  holdHours: integer("hold_hours").notNull().default(72), // a won reward is held this long once they give an email
  quickHoldMinutes: integer("quick_hold_minutes").notNull().default(60), // held this long with no email
  spinsPerHourPerNetwork: integer("spins_per_hour").notNull().default(5),
  validThru: ts("valid_thru").notNull(), // the digital cards' Valid thru
  rulesText: text("rules_text").notNull().default(""), // official rules, shown from the wheel
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at"),
});

// One spin per online vote. The server picks and reserves the reward BEFORE the wheel animates. Held → assigned (their
// own card is made when the account exists) | expired / declined (the reward goes back to the inventory).
export const rewardSpins = pgTable("reward_spins", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").references(() => onlineCampaigns.id), // online wheel campaign; null for a physical scratch-off
  channel: text("channel").notNull().default("online"), // online (reward wheel) | physical (GRANTED card scratch-off)
  voteId: uuid("vote_id").notNull(),
  sessionId: text("session_id").notNull(),
  batchId: uuid("batch_id").notNull().references(() => nearestCardBatches.id),
  kind: text("kind").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("held"), // held | assigned | expired | declined | released (scratch reward of an account that never verified)
  holdUntil: ts("hold_until").notNull(),
  email: text("email"),
  claimTokenHash: text("claim_token_hash"),
  ipHash: text("ip_hash"),
  userId: uuid("user_id").references(() => users.id),
  cardId: uuid("card_id"),
  note: text("note"),
  createdAt: ts("created_at").notNull().defaultNow(),
  assignedAt: ts("assigned_at"),
}, (t) => [
  uniqueIndex("reward_spins_vote_idx").on(t.voteId),
  uniqueIndex("reward_spins_user_idx").on(t.userId).where(sql`${t.userId} is not null and ${t.status} = 'assigned'`),
  index("reward_spins_status_idx").on(t.status, t.holdUntil),
  index("reward_spins_ip_idx").on(t.ipHash, t.createdAt),
]);

// First-party ad attribution: one row per landing from an ad link (or a direct visit) on /vote.
export const adVisits = pgTable("ad_visits", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id").notNull(),
  platform: text("platform").notNull(), // facebook | instagram | google | other | direct
  campaign: text("campaign"), campaignId: text("campaign_id"), adGroup: text("ad_group"), adId: text("ad_id"),
  utmSource: text("utm_source"), utmMedium: text("utm_medium"), utmCampaign: text("utm_campaign"), utmContent: text("utm_content"), utmTerm: text("utm_term"),
  clickIdKind: text("click_id_kind"), clickId: text("click_id"),
  landing: text("landing"), referrer: text("referrer"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("ad_visits_session_idx").on(t.sessionId), index("ad_visits_campaign_idx").on(t.platform, t.campaign)]);

// Ad spend the main owner types in (platforms' own numbers), for cost per vote.
export const adSpend = pgTable("ad_spend", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: text("platform").notNull(),
  campaign: text("campaign").notNull(),
  amountCents: integer("amount_cents").notNull(),
  fromDay: text("from_day").notNull(), toDay: text("to_day").notNull(), // YYYY-MM-DD, Central
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/**
 * GRANTED tap links (2026-11-14, owner): each owner's personal link usenearest.com/t/<slug>, written to an NFC tap card
 * (or shown as a QR). Opening it starts the same vote; the reward is the scratch-off from THAT owner's GRANTED cards pool.
 */
export const tapLinks = pgTable("tap_links", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  slug: text("slug").notNull(),
  active: boolean("active").notNull().default(true),
  opens: integer("opens").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("tap_links_slug_idx").on(t.slug)]);

/**
 * Partner assistants (2026-11-18, owner): a Nearest Partner invites someone to help run their business. The assistant
 * has their OWN login (staff account) and, while managing, works in the partner's account for Model Calls, services &
 * prices, photos & looks, the partner page, appointments and client messages — never payouts, earnings, ID, Terms or
 * account settings. Partners only. See src/lib/assistants.ts.
 */
export const partnerAssistants = pgTable("partner_assistants", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercase — their login must use this exact email
  token: text("token").notNull(), // 48 hex, invitation link
  status: text("status").notNull().default("invited"), // invited | active | removed
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  // Contract signing (2026-11-23): legal name + department shown on agreements she signs for Nearest; can_sign is the owner's switch.
  legalName: text("legal_name"),
  title: text("title"),
  canSign: boolean("can_sign").notNull().default(false),
  inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("partner_assistants_partner_idx").on(t.partnerId), index("partner_assistants_user_idx").on(t.userId), index("partner_assistants_token_idx").on(t.token)]);

/**
 * Areas (2026-11-22, owner): who works which part of a market. A city belongs to one owner (area_cities); a ZIP can
 * override its city (area_zips — used to split the City of Dallas North / South / East). areaOwnerFor() in
 * src/lib/areas.ts: ZIP first, then city. Prospect routing, Where to recruit, organizations, pop-ups and reports use it.
 */
export const areaCities = pgTable("area_cities", {
  cityId: integer("city_id").primaryKey().references(() => cities.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("area_cities_owner_idx").on(t.ownerId)]);

export const areaZips = pgTable("area_zips", {
  zip: text("zip").primaryKey(), // 5 digits
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  cityId: integer("city_id").references(() => cities.id), // the city the ZIP sits in (for display)
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("area_zips_owner_idx").on(t.ownerId)]);

/**
 * Owner assistants (2026-11-22, owner): an owner invites a personal assistant who works ONLY that owner's outreach and
 * area — organizations, contacts, calls/emails log, meetings and drop-offs, card requests (owner approves), pop-up
 * events, pro prospects and sign-up links, ad prep (owner approves), ad spend, tracking IDs and the live vote map. Their
 * own staff login at /outreach. Never money, students, card codes, settings or other owners' areas. src/lib/team.ts.
 */
export const teamAssistants = pgTable("team_assistants", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercase — their login must use this exact email
  token: text("token").notNull(), // 48 hex
  status: text("status").notNull().default("invited"), // invited | active | removed | ended (work check — locked out)
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  // Contract signing (2026-11-23): legal name + department shown on agreements she signs for Nearest; can_sign is the owner's switch.
  legalName: text("legal_name"),
  title: text("title"),
  canSign: boolean("can_sign").notNull().default(false),
  inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  // Work check (2026-12-03, owner): on check_at, total logged work below check_min_minutes → status "ended" (locked out,
  // termination notice). check_status scheduled | passed | ended | cancelled. ended_minutes = the logged work at the check.
  checkAt: timestamp("check_at", { withTimezone: true }), checkMinMinutes: integer("check_min_minutes"), checkStatus: text("check_status"),
  endedAt: timestamp("ended_at", { withTimezone: true }), endedMinutes: integer("ended_minutes"), endNotice: text("end_notice"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("team_assistants_owner_idx").on(t.ownerId), index("team_assistants_user_idx").on(t.userId), index("team_assistants_token_idx").on(t.token)]);

/**
 * Lockout views (2026-12-08, owner): every time an assistant whose access was ended by a work check signs in and the
 * black Notice of Termination screen opens, a row is saved (10-minute de-dupe) so the owner knows she tried and saw it.
 */
export const assistantLockViews = pgTable("assistant_lock_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  assistantId: uuid("assistant_id").notNull().references(() => teamAssistants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  ip: text("ip"),
  device: text("device"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("assistant_lock_views_assistant_idx").on(t.assistantId, t.at)]);

/** People the team talks to at an organization (card_places) or about a pop-up. Private — owners and their assistant only. */
export const fieldContacts = pgTable("field_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  placeId: uuid("place_id").references(() => cardPlaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title"),
  phone: text("phone"),
  email: text("email"),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("field_contacts_place_idx").on(t.placeId)]);

/** Every call, email, text, visit or note — insert only (the timeline). */
export const fieldTouches = pgTable("field_touches", {
  id: uuid("id").primaryKey().defaultRandom(),
  placeId: uuid("place_id").references(() => cardPlaces.id, { onDelete: "cascade" }),
  popupId: uuid("popup_id"),
  contactId: uuid("contact_id"),
  kind: text("kind").notNull(), // call | email | text | visit | note
  summary: text("summary").notNull(),
  // Call log (2026-11-28): how it went (CALL_OUTCOMES in src/lib/field-calls.ts), the call-back day it set, and that call-back task.
  outcome: text("outcome"),
  callBackOn: text("call_back_on"), // YYYY-MM-DD (Central)
  taskId: uuid("task_id"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("field_touches_place_idx").on(t.placeId, t.at), index("field_touches_popup_idx").on(t.popupId)]);

/** Next steps booked with an organization: in-person meeting, virtual meeting or a card drop-off (who goes = ownerId). */
export const fieldSteps = pgTable("field_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  placeId: uuid("place_id").notNull().references(() => cardPlaces.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id), // the owner it's booked for
  kind: text("kind").notNull(), // meeting | virtual | dropoff
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  contactId: uuid("contact_id"),
  meetWith: text("meet_with"),
  link: text("link"), // virtual meeting link
  notes: text("notes"),
  status: text("status").notNull().default("planned"), // planned | done | cancelled
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("field_steps_owner_idx").on(t.ownerId, t.startsAt), index("field_steps_place_idx").on(t.placeId)]);

/**
 * Pop-up sign-up events: Nearest's own (at an organization) or someone else's event Nearest signed up for as a vendor.
 * Confirmed events have a public page /pop-ups/<id>. Professionals come in person to sign up; signups is recorded after.
 */
export const fieldPopups = pgTable("field_popups", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("ours"), // ours | vendor (someone else's event Nearest joined)
  hostName: text("host_name"), // organization or company hosting
  placeId: uuid("place_id"),
  street: text("street").notNull(),
  cityId: integer("city_id").references(() => cities.id),
  cityName: text("city_name").notNull(),
  state: text("state").notNull().default("TX"),
  zip: text("zip").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  details: text("details"), // shown on the public page
  sourceUrl: text("source_url"), // the event listing (Facebook etc.)
  contactName: text("contact_name"), // private
  contact: text("contact"), // private
  notes: text("notes"), // private
  status: text("status").notNull().default("planned"), // planned | confirmed | done | cancelled
  signups: integer("signups"),
  // Costs (2026-11-23): free-text so "Free", "$40", "$25 per table" all work. Anything that costs money shows "Needs owner".
  spaceCost: text("space_cost"), // our own pop-up: is the space free or paid
  vendorFee: text("vendor_fee"), // someone else's event: what they charge us
  ourFee: text("our_fee"), // our own pop-up: what we charge other vendors
  bring: text("bring"), // what we bring (refreshments, cards, banner…)
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("field_popups_owner_idx").on(t.ownerId, t.startsAt)]);

/** Ad campaigns an assistant prepares; the owner approves and launches them (assistants never enter a card). */
export const adDrafts = pgTable("ad_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  platform: text("platform").notNull(), // facebook | instagram | tiktok | google
  name: text("name").notNull(),
  goal: text("goal"),
  audience: text("audience"),
  budgetCents: integer("budget_cents"),
  budgetKind: text("budget_kind").notNull().default("daily"), // daily | total
  startsOn: text("starts_on"), endsOn: text("ends_on"), // YYYY-MM-DD
  headline: text("headline"),
  primaryText: text("primary_text"),
  link: text("link"),
  creative: text("creative"), // link to the images/video (Drive, Canva…)
  notes: text("notes"),
  status: text("status").notNull().default("draft"), // draft | submitted | approved | changes | launched
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("ad_drafts_owner_idx").on(t.ownerId, t.status)]);

/**
 * Field tasks (2026-11-23): an owner's assistant's to-do list. Made by the owner, by the assistant, or by the daily AI
 * plan (src/lib/field-plan.ts). Status todo → work → needs (sent to the owner) → done (report sent) → approved, or back.
 * A finished task carries a report: summary + every call/visit in field_task_calls. Owner gets a bell + email on start,
 * send and complete; the assistant gets one when the owner adds, approves or sends back.
 */
export const fieldTasks = pgTable("field_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  assistantId: uuid("assistant_id"), // team_assistants.id; null = any assistant of the owner
  title: text("title").notNull(),
  why: text("why"),
  steps: jsonb("steps").$type<string[]>().notNull().default([]),
  dueDate: text("due_date").notNull(), // YYYY-MM-DD (Central)
  dueTime: text("due_time"), // "9:00 AM"
  priority: text("priority").notNull().default("normal"), // high | normal
  repeat: text("repeat").notNull().default("once"), // once | weekdays (a template the plan copies each weekday)
  repeatOf: uuid("repeat_of"),
  source: text("source").notNull().default("owner"), // owner | assistant | ai
  kind: text("kind").notNull().default("general"), // calls | cards | schools | pros | popups | edu | ads | research | training | general
  placeId: uuid("place_id"), // the organization a call-back task is for (2026-11-28)
  minutes: integer("minutes"), // about how long the task takes (daily plan checklist, 2026-11-30)
  seq: integer("seq"), // order in the day's checklist (daily plan, 2026-11-30)
  // Owner works an assistant's task (2026-11-30): ownerWorkingAt = the owner opened it privately (the assistant never
  // sees it); startedBy = who tapped Start (an assistant); completedBy = who finished it (owner or assistant).
  ownerWorkingAt: timestamp("owner_working_at", { withTimezone: true }),
  startedBy: uuid("started_by"),
  completedBy: uuid("completed_by"),
  status: text("status").notNull().default("todo"), // todo | work | needs | done | approved | back
  needsMsg: text("needs_msg"),
  backNote: text("back_note"),
  summary: text("summary"),
  cardsAsked: integer("cards_asked"),
  createdBy: uuid("created_by").references(() => users.id),
  startedAt: timestamp("started_at", { withTimezone: true }),
  doneAt: timestamp("done_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("field_tasks_owner_idx").on(t.ownerId, t.dueDate), index("field_tasks_status_idx").on(t.ownerId, t.status)]);

/** Every call, email, text or visit reported when a task is finished (date/time, place, person, outcome, next step). */
export const fieldTaskCalls = pgTable("field_task_calls", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => fieldTasks.id, { onDelete: "cascade" }),
  at: timestamp("at", { withTimezone: true }).notNull(),
  how: text("how").notNull().default("call"), // call | email | text | visit
  orgName: text("org_name").notNull(),
  address: text("address").notNull(),
  placeId: uuid("place_id"),
  person: text("person").notNull(),
  personTitle: text("person_title"),
  contact: text("contact"),
  outcome: text("outcome").notNull(),
  notes: text("notes"),
  nextStep: text("next_step"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("field_task_calls_task_idx").on(t.taskId)]);

/** Daily AI plan settings per owner (send hour in Central, hours of work per day). */
export const fieldPlanSettings = pgTable("field_plan_settings", {
  ownerId: uuid("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  on: boolean("on").notNull().default(true),
  hour: integer("hour").notNull().default(7), // 6–10, Central
  hours: integer("hours").notNull().default(4),
  lastPlanDate: text("last_plan_date"),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

/** Minutes an assistant spends working in /outreach, per Central day (page pings while the tab is visible). */
export const fieldPresence = pgTable("field_presence", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  day: text("day").notNull(),
  minutes: integer("minutes").notNull().default(0), // WORKED: only time followed by something saved (2026-11-26)
  // Open time not counted yet: it moves into minutes when they save something, or into idle when
  // field.idle_reset_minutes pass with nothing saved (the clock starts over).
  pending: integer("pending").notNull().default(0),
  pendingSince: timestamp("pending_since", { withTimezone: true }),
  idle: integer("idle").notNull().default(0),
  firstAt: timestamp("first_at", { withTimezone: true }).notNull().defaultNow(),
  lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("field_presence_user_day").on(t.userId, t.day)]);

/** Training steps an assistant has ticked (lessons in src/lib/training.ts). */
export const fieldTraining = pgTable("field_training", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lesson: text("lesson").notNull(),
  step: integer("step").notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("field_training_step").on(t.userId, t.lesson, t.step)]);

/**
 * Video educators (2026-11-23): creators found on Instagram/TikTok/Facebook/YouTube to make paid step-by-step training
 * videos for Learn at Nearest. Status found → talking → price (needs owner) → agreed (owner approved) → contract → received.
 */
/** Team meetings (2026-11-23): set up inside Nearest by anyone on an owner's team; video via Google Meet or Facebook only. */
export const teamMeetings = pgTable("team_meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id), // whose team
  title: text("title").notNull(),
  agenda: text("agenda"),
  startsAt: ts("starts_at").notNull(),
  minutes: integer("minutes").notNull().default(30),
  how: text("how").notNull().default("video"), // video | in_person | phone
  link: text("link"), // Google Meet or Facebook/Messenger link
  place: text("place"), // in person: where; phone: number to call
  attendees: jsonb("attendees").$type<string[]>().notNull().default([]), // user ids
  status: text("status").notNull().default("planned"), // planned | cancelled | done
  notes: text("notes"), // meeting notes, filled in after
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** The Note Room (2026-11-23): one shared note board per owner's team. */
export const teamNotes = pgTable("team_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  authorId: uuid("author_id").notNull().references(() => users.id),
  parentId: uuid("parent_id"), // a reply → the note it answers (replies are one level deep)
  body: text("body").notNull(),
  pinned: boolean("pinned").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  editedAt: ts("edited_at"),
});

export const educators = pgTable("educators", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  platform: text("platform").notNull(),
  handle: text("handle"),
  phone: text("phone"),
  email: text("email"),
  skill: text("skill").notNull(),
  spokeAt: text("spoke_at"),
  asked: text("asked"),
  price: text("price"),
  products: text("products"),
  notes: text("notes"),
  status: text("status").notNull().default("found"), // found | talking | price | agreed | received | no
  ownerNote: text("owner_note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("educators_owner_idx").on(t.ownerId)]);

/**
 * The Training Video Production, License & Confidentiality Agreement sent to an educator (src/lib/educator-agreement.ts,
 * versioned). Signed for Nearest by an assistant the owner allowed (can_sign) when sent; the creator opens the emailed
 * link (/agreement/[token], token hash only), fills their part, types their name; then uploads the video there.
 */
export const educatorContracts = pgTable("educator_contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  educatorId: uuid("educator_id").notNull().references(() => educators.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  version: text("version").notNull(),
  fields: jsonb("fields").$type<Record<string, string>>().notNull(),
  nearestSigner: text("nearest_signer").notNull(),
  nearestTitle: text("nearest_title").notNull(),
  nearestSignedAt: timestamp("nearest_signed_at", { withTimezone: true }).notNull(),
  nearestIp: text("nearest_ip"),
  creatorName: text("creator_name"),
  creatorSignedAt: timestamp("creator_signed_at", { withTimezone: true }),
  creatorIp: text("creator_ip"),
  creatorAgent: text("creator_agent"),
  status: text("status").notNull().default("sent"), // sent | signed | uploaded | cancelled
  videoUrl: text("video_url"),
  videoAccess: text("video_access"),
  videoName: text("video_name"),
  productList: text("product_list"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("educator_contracts_token").on(t.tokenHash), index("educator_contracts_educator_idx").on(t.educatorId)]);

/**
 * Model Call Classes (2026-11-28, owner): a hands-on class Nearest runs. Hairdressers (pros in the chosen categories)
 * buy a seat in Learn at Nearest; once min_seats are paid the class opens to models as a normal-looking Model Call
 * (two Nearest-set prices: bring your own hair / hair included), one model per paid seat. All money goes to Nearest.
 * Model spots are final; when Nearest cancels, every seat and model gets the full amount back as Nearest credit.
 */
export const liveClasses = pgTable("live_classes", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(), // what pros see, e.g. "Sleek Ponytail Masterclass"
  modelTitle: text("model_title").notNull(), // what models see, e.g. "Sleek Ponytail" (no class wording)
  educatorName: text("educator_name").notNull(),
  educatorTitle: text("educator_title"),
  description: text("description"), // for hairdressers
  modelAbout: text("model_about"), // for models
  prepNote: text("prep_note"), // "Before you come" for models
  ownHairNote: text("own_hair_note"), // what to bring when they bring their own hair
  bringNote: text("bring_note"), // anything else models should bring
  categoryIds: jsonb("category_ids").$type<number[]>().notNull().default([]), // who sees it
  cityIds: jsonb("city_ids").$type<number[]>(), // null = every city
  cityId: integer("city_id").references(() => cities.id), // where it happens (shown as the city)
  place: text("place"), // street address — shown only to people with a paid spot
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  serviceMinutes: integer("service_minutes").notNull().default(120),
  seats: integer("seats").notNull(),
  minSeats: integer("min_seats").notNull(),
  seatPriceCents: integer("seat_price_cents").notNull(),
  signupClosesAt: ts("signup_closes_at").notNull(),
  priceOwnCents: integer("price_own_cents").notNull(),
  priceHairCents: integer("price_hair_cents").notNull(),
  notify: boolean("notify").notNull().default(true),
  status: text("status").notNull().default("draft"), // draft | published | cancelled | done
  publishedAt: ts("published_at"),
  cancelledAt: ts("cancelled_at"),
  cancelReason: text("cancel_reason"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const classSeats = pgTable("class_seats", {
  id: uuid("id").primaryKey().defaultRandom(),
  classId: uuid("class_id").notNull().references(() => liveClasses.id, { onDelete: "cascade" }),
  proId: uuid("pro_id").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"), // pending | paid | credited
  amountCents: integer("amount_cents").notNull(), // full seat price
  creditCents: integer("credit_cents").notNull().default(0), // Nearest credit used
  stripeSessionId: text("stripe_session_id"),
  seatNo: integer("seat_no"),
  consentAt: ts("consent_at"),
  paidAt: ts("paid_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("class_seats_class_pro_idx").on(t.classId, t.proId)]);

export const classModels = pgTable("class_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  classId: uuid("class_id").notNull().references(() => liveClasses.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  option: text("option").notNull(), // own | hair
  arriveAt: ts("arrive_at").notNull(),
  status: text("status").notNull().default("pending"), // pending | paid | credited
  amountCents: integer("amount_cents").notNull(), // full price (booking fee included)
  feeCents: integer("fee_cents").notNull().default(0), // the Deposit/Booking Fee part
  creditCents: integer("credit_cents").notNull().default(0),
  stripeSessionId: text("stripe_session_id"),
  seatId: uuid("seat_id").references(() => classSeats.id), // the hairdresser paired with this model
  consentAt: ts("consent_at"),
  paidAt: ts("paid_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("class_models_class_user_idx").on(t.classId, t.userId)]);

/* ── Free class series (2026-12-25, owner): The Fluffy Ponytail — its own link, every Sunday ── */

/** One free class with its own link (usenearest.com/<slug>). Photos, video and the optional bag are set in admin. */
export const classSeries = pgTable("class_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  studentTitle: text("student_title"), // the name students (models) see — never the same as the class name (null = class name)
  studentSlug: text("student_slug"), // students' own link: /model-call/<student_slug> (pros use /class/<slug>)
  description: text("description"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  videoUrl: text("video_url"),
  categoryId: integer("category_id"), // the city limit is counted in this category (Hair)
  categoryIds: jsonb("category_ids").$type<number[]>().notNull().default([]), // pros in these categories see it
  cityIds: jsonb("city_ids").$type<number[]>(), // null = every city
  educatorName: text("educator_name"),
  educatorTitle: text("educator_title"),
  learn: text("learn"), // What you'll learn (professionals)
  modelGets: text("model_gets"), // What the model gets (students)
  beforeNote: text("before_note"), // Before you come
  bringNote: text("bring_note"), // What to bring (professionals)
  studentBring: text("student_bring"), // What to bring (students / models)
  eligibility: text("eligibility").notNull().default("students"), // who may be a model: students | nonstudents | everyone
  proExpect: text("pro_expect"), // What to expect from your student model (professionals only; null = DEFAULT_PRO_EXPECT)
  sponsored: boolean("sponsored").notNull().default(true), // Fully sponsored class → "What's included"
  included: jsonb("included").$type<string[]>().notNull().default([]), // What's included — professionals
  studentIncluded: jsonb("student_included").$type<string[]>(), // What's included — students (null = STUDENT_INCLUDED)
  afterClass: text("after_class"), // what happens after class (photos, lineup, video)
  waiverOn: boolean("waiver_on").notNull().default(true), // every model signs a waiver (a parent/guardian for under 18)
  earlyAccessAt: ts("early_access_at"), // Nearest Classroom (2026-12-28): enrolled account holders may register from here…
  publicAt: ts("public_at"), // …and everyone else from here (null = open as soon as it is published)
  publishedAt: ts("published_at"),
  showInModelCalls: boolean("show_in_model_calls").notNull().default(true),
  bagItems: jsonb("bag_items").$type<{ name: string; qty: number }[]>().notNull().default([]),
  bagPriceCents: integer("bag_price_cents"),
  bagCount: integer("bag_count"),
  bagOn: boolean("bag_on").notNull().default(false),
  status: text("status").notNull().default("draft"), // draft | published
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("class_series_slug_idx").on(t.slug), uniqueIndex("class_series_student_slug_idx").on(t.studentSlug)]);

/** One Sunday of a series: time, private address and seats for each side. */
export const classDates = pgTable("class_dates", {
  id: uuid("id").primaryKey().defaultRandom(),
  seriesId: uuid("series_id").notNull().references(() => classSeries.id, { onDelete: "cascade" }),
  checkinAt: ts("checkin_at"), // check-in + before photos (null = 15 minutes before)
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  cityId: integer("city_id").references(() => cities.id),
  place: text("place"), // street address — shown only to people signed up
  proSeats: integer("pro_seats").notNull(),
  studentSeats: integer("student_seats").notNull(),
  heldPro: integer("held_pro").notNull().default(0), // spots the owner holds by hand (2026-12-27) — count as taken
  heldStudent: integer("held_student").notNull().default(0),
  status: text("status").notNull().default("open"), // open | cancelled | done
  cancelReason: text("cancel_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/**
 * A person's place in one Sunday. held = waiting for the normal verification/approval; ready = verified, 24 hours to
 * sign up (deadline_at); signed = officially signed up; released / given_up / cancelled = no longer holding a seat.
 */
export const classHolds = pgTable("class_holds", {
  id: uuid("id").primaryKey().defaultRandom(),
  dateId: uuid("date_id").notNull().references(() => classDates.id, { onDelete: "cascade" }),
  seriesId: uuid("series_id").notNull().references(() => classSeries.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  side: text("side").notNull(), // pro | student
  cityId: integer("city_id"), // pros: the city their First In spot is counted in
  status: text("status").notNull().default("held"),
  readyAt: ts("ready_at"),
  deadlineAt: ts("deadline_at"),
  signedAt: ts("signed_at"),
  consentAt: ts("consent_at"),
  releasedAt: ts("released_at"),
  releaseReason: text("release_reason"),
  reminderAt: ts("reminder_at"),
  bagStatus: text("bag_status").notNull().default("none"), // none | pending | paid | refunded
  bagCents: integer("bag_cents"),
  bagSession: text("bag_session"),
  bagPaymentIntent: text("bag_payment_intent"),
  bagPaidAt: ts("bag_paid_at"),
  checkedInAt: ts("checked_in_at"),
  // Non-student models on standby (2026-12-27): their own invite code, and on the invitee's seat who invited them.
  inviteCode: text("invite_code"),
  invitedByHoldId: uuid("invited_by_hold_id"),
  confirmedVia: text("confirmed_via"), // standby → confirmed by: student | pro | open (a spot opened 7 days before)
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("class_holds_date_user_idx").on(t.dateId, t.userId), uniqueIndex("class_holds_invite_code_idx").on(t.inviteCode), index("class_holds_invited_by_idx").on(t.invitedByHoldId)]);

/**
 * Nearest Classroom enrollment (2026-12-28, owner spec): one row per person per side — "pro" (free hands-on training)
 * or "model". Signed once with the Classroom Terms (scroll-to-read, printed name + drawn signature); under 18 the
 * parent/guardian signs too (status pending_guardian until then). Picking a class date still happens on each class.
 */
export const classroomEnrollments = pgTable("classroom_enrollments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // pro | model
  status: text("status").notNull().default("active"), // pending_guardian | active | paused | removed
  cityId: integer("city_id"),
  zip: text("zip"),
  categoryId: integer("category_id"), // professionals: main service
  prefs: jsonb("prefs").$type<Record<string, string | string[]>>().notNull().default({}),
  allergies: text("allergies"),
  termsVersion: text("terms_version").notNull(),
  printedName: text("printed_name").notNull(),
  signature: text("signature").notNull(), // the drawn signature (PNG data URL, small)
  signedAt: ts("signed_at").notNull(),
  ackTerms: boolean("ack_terms").notNull().default(false),
  ackRisk: boolean("ack_risk").notNull().default(false),
  ackNoGuarantee: boolean("ack_no_guarantee").notNull().default(false),
  mediaOk: boolean("media_ok").notNull().default(false), // separate photo & video consent
  ip: text("ip"),
  userAgent: text("user_agent"),
  guardianEmail: text("guardian_email"),
  guardianTokenHash: text("guardian_token_hash"),
  guardianSentAt: ts("guardian_sent_at"),
  guardianName: text("guardian_name"),
  guardianRelationship: text("guardian_relationship"),
  guardianPhone: text("guardian_phone"),
  guardianSignerEmail: text("guardian_signer_email"),
  guardianPrinted: text("guardian_printed"),
  guardianSignature: text("guardian_signature"),
  guardianSignedAt: ts("guardian_signed_at"),
  guardianIp: text("guardian_ip"),
  /** Earlier signed versions (a re-sign of updated Terms moves the old signature here — never deleted). */
  history: jsonb("history").$type<Record<string, unknown>[]>().notNull().default([]),
  statusNote: text("status_note"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("classroom_enroll_user_kind_idx").on(t.userId, t.kind), uniqueIndex("classroom_enroll_guardian_idx").on(t.guardianTokenHash), index("classroom_enroll_kind_idx").on(t.kind, t.status)]);

/** A model's class waiver — signed by the model (18+) or a parent/legal guardian (under 18). One per seat. */
/* Marketplace Demo Profiles (2026-12-29, owner): sample professionals shown AFTER every real professional, labeled
   "Sample profile". Their own tables — never users / professional_profiles — so they never count toward registrations,
   capacity, bookings, revenue or ads, and they have no login, email, payments or notifications. */
export const demoProfiles = pgTable("demo_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  seedKey: text("seed_key"), // the first 50 are seeded once; null for profiles made by hand
  displayName: text("display_name").notNull(),
  businessName: text("business_name"),
  photoUrl: text("photo_url"),
  cityId: integer("city_id").references(() => cities.id),
  categoryId: integer("category_id").references(() => categories.id),
  bio: text("bio").notNull().default(""),
  specialties: jsonb("specialties").$type<string[]>().notNull().default([]),
  services: jsonb("services").$type<{ name: string; priceCents: number; minutes: number }[]>().notNull().default([]),
  portfolio: jsonb("portfolio").$type<string[]>().notNull().default([]),
  active: boolean("active").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("demo_profiles_seed_idx").on(t.seedKey), index("demo_profiles_active_idx").on(t.active)]);

/** "Request This Service" on a sample profile — genuine interest, kept even if the sample profile is deleted. */
export const demoRequests = pgTable("demo_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  demoId: uuid("demo_id").references(() => demoProfiles.id, { onDelete: "set null" }),
  demoName: text("demo_name").notNull(),
  categoryName: text("category_name"),
  cityName: text("city_name"),
  serviceName: text("service_name").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  note: text("note"),
  status: text("status").notNull().default("new"), // new | contacted | closed
  ip: text("ip"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("demo_requests_created_idx").on(t.createdAt)]);

/* Trending styles (2026-12-29, owner): styles the main owner adds from social media. They show in the moving
   "Trending now" strip next to the styles booked most this week (counted from bookings, nothing stored). */
export const trendingStyles = pgTable("trending_styles", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  categoryId: integer("category_id").references(() => categories.id),
  photoUrl: text("photo_url").notNull(),
  source: text("source").notNull().default("instagram"), // instagram | tiktok | pinterest | facebook | other
  postUrl: text("post_url"), // private — only the owner sees it
  showUntil: ts("show_until"), // null = until taken down
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  permissionAt: ts("permission_at").notNull(),
  addedBy: uuid("added_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("trending_styles_active_idx").on(t.active)]);

export const classWaivers = pgTable("class_waivers", {
  id: uuid("id").primaryKey().defaultRandom(),
  holdId: uuid("hold_id").notNull().references(() => classHolds.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // the model
  signer: text("signer").notNull(), // self | guardian
  tokenHash: text("token_hash"), // guardian email link (sha256 of the token)
  sentTo: text("sent_to"), // guardian email the link went to
  sentAt: ts("sent_at"),
  signerName: text("signer_name"),
  relationship: text("relationship"),
  signerPhone: text("signer_phone"),
  signerEmail: text("signer_email"),
  serviceConsent: boolean("service_consent").notNull().default(false),
  participationAck: boolean("participation_ack").notNull().default(false),
  hasAllergies: boolean("has_allergies"),
  allergies: text("allergies"),
  photoOk: boolean("photo_ok"),
  videoOk: boolean("video_ok"),
  promoOk: boolean("promo_ok"),
  signature: text("signature"),
  signedAt: ts("signed_at"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  version: text("version"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("class_waivers_hold_idx").on(t.holdId)]);


/* ── Field team: orientation, spots & events, marketing drop-offs (2026-11-29, owner) ── */

/** "I understand" per orientation section (src/lib/orientation.ts). A new ORIENTATION_VERSION asks again. */
export const teamOrientationAcks = pgTable("team_orientation_acks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  section: text("section").notNull(),
  version: text("version").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("team_orientation_acks_idx").on(t.userId, t.section, t.version)]);

/** Places people gather that aren't an organization to call: rinks, malls, parks, games, events, beauty supply, schools, expos. */
export const fieldSpots = pgTable("field_spots", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id), // the team (area owner)
  name: text("name").notNull(),
  audience: text("audience").notNull().default("students"), // students | pros | both
  kind: text("kind").notNull().default("other"), // SPOT_KINDS in src/lib/field-spots.ts
  street: text("street"), zip: text("zip"), state: text("state"), cityId: integer("city_id").references(() => cities.id), address: text("address"),
  whenText: text("when_text"), // "Fri and Sat, 7–11 PM"
  eventAt: timestamp("event_at", { withTimezone: true }), // one-time events
  ages: text("ages"), // high_school | college | mixed | adults
  source: text("source"), notes: text("notes"),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [index("field_spots_owner_idx").on(t.ownerId, t.createdAt)]);

/** A business that approved our posters / flyers / cards / counter display. status approved → up (→ removed). */
export const marketingDropoffs = pgTable("marketing_dropoffs", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  audience: text("audience").notNull().default("students"),
  street: text("street"), zip: text("zip"), state: text("state"), cityId: integer("city_id").references(() => cities.id), address: text("address"),
  approverName: text("approver_name").notNull(), approverContact: text("approver_contact"), approvedOn: text("approved_on"), // YYYY-MM-DD
  posters: integer("posters").notNull().default(0), posterSize: text("poster_size"),
  flyers: integer("flyers").notNull().default(0), cards: integer("cards").notNull().default(0), displays: integer("displays").notNull().default(0),
  placement: text("placement"), // where it goes
  delivery: text("delivery").notNull().default("anyone"), // anyone | person | they | we
  deliverTo: text("deliver_to"), // the person to hand it to
  whenText: text("when_text"), deliverOn: text("deliver_on"), // set day (YYYY-MM-DD) when they gave one
  notes: text("notes"), photoUrl: text("photo_url"),
  status: text("status").notNull().default("approved"), // approved | up | removed
  qrCode: text("qr_code").notNull(), // /d/<code> → vote page; votes counted from ad_visits utm_campaign
  opens: integer("opens").notNull().default(0),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }), deliveredBy: uuid("delivered_by").references(() => users.id), deliveredPhoto: text("delivered_photo"),
  restockOn: text("restock_on"), restockTaskId: uuid("restock_task_id"),
  // Community placements (2026-12-01): the full placement record. status adds prospect | contacted | follow_up | declined
  // (before a yes); approved = said yes; up = installed/active (expired = up past end_on); removed.
  category: text("category"), phone: text("phone"), contactEmail: text("contact_email"), decisionMaker: text("decision_maker"),
  locationCode: text("location_code"), // NCP-0001 — shown on the poster and in reports (never a credential)
  material: text("material"), headline: text("headline"),
  approachedOn: text("approached_on"), contactMethod: text("contact_method"), declineReason: text("decline_reason"), followUpOn: text("follow_up_on"),
  startOn: text("start_on"), endOn: text("end_on"), removedOn: text("removed_on"), extendedAt: timestamp("extended_at", { withTimezone: true }), removalTaskId: uuid("removal_task_id"),
  feedback: text("feedback"), earlyRemovalOk: boolean("early_removal_ok").notNull().default(true),
  recognitionOk: boolean("recognition_ok").notNull().default(false), recognition: jsonb("recognition").$type<string[]>().notNull().default([]),
  agreementName: text("agreement_name"), agreementAt: timestamp("agreement_at", { withTimezone: true }), agreementBy: uuid("agreement_by").references(() => users.id),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [uniqueIndex("marketing_dropoffs_qr_idx").on(t.qrCode), uniqueIndex("marketing_dropoffs_location_idx").on(t.locationCode), index("marketing_dropoffs_owner_idx").on(t.ownerId, t.status)]);

// GRANTED Gold pass-along campaigns (2026-12-01, main owner only). A campaign groups Gold cards (nearest_card_batches
// purpose "gold", pass_campaign_id) under an optional total limit. status draft | active | paused | stopped | maxed;
// claimed is raised in the same statement as a card's claim, so the total can never be passed.
export const passCampaigns = pgTable("pass_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull().default("gold"),
  name: text("name").notNull(),
  totalCap: integer("total_cap"),
  claimed: integer("claimed").notNull().default(0),
  status: text("status").notNull().default("draft"),
  validThru: timestamp("valid_thru", { withTimezone: true }).notNull(),
  // Relay rules (2026-12-03, owner): the holder has pass_hours (24–72) to pass the card and get the next person linked;
  // a linked person has verify_days to finish registration + verification. pending = rewards stay pending until passed.
  passHours: integer("pass_hours").notNull().default(48),
  verifyDays: integer("verify_days").notNull().default(7),
  pending: boolean("pending").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Parent Gift Referral QR links (2026-12-01, main owner only). One per printed card run: usenearest.com/g/<code> opens the
// vote and, after it, the campaign's free-service voucher is added (no number or code to type). The code is a random
// server-side id — never the campaign's 16-digit number or security code.
export const giftLinks = pgTable("gift_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(),
  batchId: uuid("batch_id").notNull().references(() => nearestCardBatches.id),
  label: text("label").notNull(),
  cardsGiven: integer("cards_given").notNull().default(0),
  opens: integer("opens").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("gift_links_code_idx").on(t.code)]);

/**
 * Community business supporters (2026-12-02, owner): businesses that let Nearest place cards/materials (organizations,
 * community placements, pop-up hosts) and said YES to being listed on the website. Name, kind, city and an OPTIONAL
 * comment; logo optional (initials otherwise). Owners' adds are published right away; an assistant's add waits for the
 * owner. A business can ask to come off any time (status removed). source = where it was added from.
 */
export const communitySupporters = pgTable("community_supporters", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id), // team (area owner)
  name: text("name").notNull(),
  kind: text("kind"), // "Coffee shop", "Church" … (shown)
  cityName: text("city_name"),
  state: text("state"),
  comment: text("comment"), // optional, shown in quotes
  logoUrl: text("logo_url"), // public Blob image; initials when empty
  saidYesName: text("said_yes_name").notNull(), // who gave permission (internal)
  saidYesTitle: text("said_yes_title"),
  street: text("street"), zip: text("zip"), lat: doublePrecision("lat"), lng: doublePrecision("lng"), // map point (geocoded; city center if not found)
  sourceType: text("source_type").notNull().default("manual"), // org | placement | popup | manual
  sourceId: text("source_id"),
  status: text("status").notNull().default("pending"), // pending | published | removed
  addedBy: uuid("added_by").references(() => users.id),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedReason: text("removed_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("community_supporters_status_idx").on(t.status, t.createdAt), uniqueIndex("community_supporters_source_idx").on(t.sourceType, t.sourceId)]);

/**
 * Gold (students) / Platinum (professionals) RELAY (2026-12-03, owner). Pickups = where a waiting card is handed out
 * (a business with a release secret number, or an owner). Holds = the card's chain of holders: released at a pickup
 * or passed with a 6-digit pass code; "linked" until the person is fully registered + verified, then "holding" (must
 * pass within the campaign's pass_hours), "confirmed" once the next person completes, "last" when they took the last
 * gift, "expired" when a deadline was missed. Public map shows cities only, never people.
 */
export const passPickups = pgTable("pass_pickups", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("business"), // business | owner
  street: text("street"), cityName: text("city_name"), state: text("state").default("TX"), zip: text("zip"),
  lat: doublePrecision("lat"), lng: doublePrecision("lng"),
  pinHash: text("pin_hash").notNull(), // release secret number (sha256 with the pickup id)
  public: boolean("public").notNull().default(false), // shown on the map as a pickup (businesses only)
  active: boolean("active").notNull().default(true),
  qrCode: text("qr_code"), // the store's own QR → usenearest.com/pk/<qr_code> (2026-12-03)
  // Black Cards page (2026-12-05): materials dropped off at the store → its street address shows on Nearest LIVE.
  // public = on the map (name + city only until materials_at is set).
  materialsAt: timestamp("materials_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("pass_pickups_qr_idx").on(t.qrCode)]);

export const passHolds = pgTable("pass_holds", {
  id: uuid("id").primaryKey().defaultRandom(),
  cardId: uuid("card_id").notNull(), // nearest_card_batches (purpose gold | platinum)
  campaignId: uuid("campaign_id").notNull(),
  seq: integer("seq").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id),
  audience: text("audience").notNull(), // student | pro
  via: text("via").notNull(), // release | pass
  pickupId: uuid("pickup_id"), releasedBy: uuid("released_by"), prevHoldId: uuid("prev_hold_id"),
  status: text("status").notNull().default("linked"), // linked | holding | confirmed | last | expired
  cityName: text("city_name"),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
  readyAt: timestamp("ready_at", { withTimezone: true }), // claim complete
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  passCode: text("pass_code"), passCodeAt: timestamp("pass_code_at", { withTimezone: true }),
  rewardCardId: uuid("reward_card_id"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }), expiredAt: timestamp("expired_at", { withTimezone: true }), expireReason: text("expire_reason"),
  // Handoff (2026-12-03): a scan of the card needs the holder's Approve tap; typing the 6-digit code counts as approval.
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  // Where the claim happened (private — the public map shows the city only). pickup | device
  lat: doublePrecision("lat"), lng: doublePrecision("lng"), locationSource: text("location_source"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("pass_holds_card_user_idx").on(t.cardId, t.userId), uniqueIndex("pass_holds_card_seq_idx").on(t.cardId, t.seq), index("pass_holds_status_idx").on(t.status)]);

export const passPinTries = pgTable("pass_pin_tries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("pass_pin_tries_user_idx").on(t.userId, t.at)]);

/** Lost-card reports from Nearest LIVE (2026-12-04). open → replaced (a new card went to the original store) | closed (found / not needed). */
export const passLostReports = pgTable("pass_lost_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  cardId: uuid("card_id").notNull(),
  reporterUserId: uuid("reporter_user_id"),
  what: text("what").notNull(), // lost | damaged | not_working | other
  note: text("note"),
  contact: text("contact"), // optional, private
  ip: text("ip"),
  status: text("status").notNull().default("open"),
  replacementCardId: uuid("replacement_card_id"),
  handledBy: uuid("handled_by"), handledAt: timestamp("handled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("pass_lost_reports_card_idx").on(t.cardId), index("pass_lost_reports_status_idx").on(t.status)]);

/**
 * GRANTED Golden Cards (2026-12-05, owner): 25 one-of-a-kind printed gold cards (GOLD 01 … GOLD 25). Each has its own
 * 16-digit number + 4-digit code and its own value set by the main owner: a number of free services that last a number
 * of months, or a percent off every booking for a number of months (months null = forever). A student types the number
 * … (2026-12-06: claimed through the relay like a Black Card — see relay_batch_id) — one Golden Card per student.
 * Claiming makes the perk as Nearest Cards (batch purpose "golden"): free → N free-service cards; percent → one
 * percent-off card at a time (kind "percent", amount_cents = basis points). Pro-honored like every Nearest Card.
 */
export const goldenCards = pgTable("golden_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: integer("seq").notNull(), // 1..25 → label GOLD 01
  number: text("number").notNull(),
  code: text("code").notNull(),
  perk: text("perk").notNull().default("free_services"), // free_services | percent_off
  freeCount: integer("free_count").notNull().default(1),
  percentBp: integer("percent_bp").notNull().default(1000), // 1000 = 10%
  months: integer("months"), // null = forever (percent only)
  status: text("status").notNull().default("unclaimed"), // unclaimed | claimed | off
  note: text("note"), // private
  claimedBy: uuid("claimed_by"), claimedAt: timestamp("claimed_at", { withTimezone: true }), claimedCity: text("claimed_city"),
  perkBatchId: uuid("perk_batch_id"), perkEndsAt: timestamp("perk_ends_at", { withTimezone: true }),
  // 2026-12-06 (owner): a Golden Card is a physical tap card that works exactly like a Black Card (waits at a store → tap →
  // vote → account → verify → the store's secret number releases it). relay_batch_id = its relay card row
  // (nearest_card_batches purpose "gold", count 1). number/code are no longer used — Golden Cards aren't typed in.
  relayBatchId: uuid("relay_batch_id"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  // 2026-12-15 (owner): the Golden Cards are the GOLDEN TICKETS. revealed_at = when the student saw the full-screen
  // "Congratulations — you have the Golden Ticket" confetti reveal (shown once, on their next visit after the claim).
  revealedAt: timestamp("revealed_at", { withTimezone: true }),
  updatedBy: uuid("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("golden_cards_seq_idx").on(t.seq), uniqueIndex("golden_cards_number_idx").on(t.number), index("golden_cards_claimed_by_idx").on(t.claimedBy), uniqueIndex("golden_cards_relay_idx").on(t.relayBatchId)]);

/**
 * Black Card helpers (2026-12-05, owner): a separate staff login (/granted) that can ONLY work the Black Cards —
 * add stores, set a store's 6-digit secret number, put a card at a store, activate/pause cards, mark materials
 * dropped off (address shows on Nearest LIVE) and check a store's secret number — plus see Nearest LIVE.
 * The main owner creates and removes them on Admin → Black Cards.
 */
export const cardHelpers = pgTable("card_helpers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  status: text("status").notNull().default("active"), // active | removed
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("card_helpers_user_idx").on(t.userId)]);

/* ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * CAMPAIGN OUTREACH CRM (2026-12-15, owner spec "Nearest — Campaign Outreach CRM"). Its own module: outreach campaigns
 * (first: Nearest GRANTED — independent donut shops), temporary callers who sign in with an admin-issued numeric access
 * number (no email/password; only a hash is stored), an imported business directory, assignments, call reports
 * (every save is its own history row), follow-ups, scripts with versions, promotional permissions, confirmed
 * participants and material deliveries. No telephone service — calls happen outside Nearest. Never holds card
 * placement information. Code: src/lib/co/*, admin /admin/co/*, caller workspace /campaign-outreach.
 * ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
export const coCampaigns = pgTable("co_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  subtitle: text("subtitle"), // banner line, e.g. "Independent donut shop outreach"
  description: text("description"),
  objectives: text("objectives"),
  instructions: text("instructions"),
  requirements: text("requirements"), // participation requirements (shown to callers)
  talkingPoints: jsonb("talking_points").$type<string[]>().notNull().default([]),
  startsOn: text("starts_on"), // YYYY-MM-DD (Central)
  endsOn: text("ends_on"),
  status: text("status").notNull().default("draft"), // draft | active | paused | completed | archived
  scriptId: uuid("script_id"),
  trialMode: boolean("trial_mode").notNull().default(true),
  trialLimit: integer("trial_limit").notNull().default(50),
  dailyLimit: integer("daily_limit"), // most new businesses one caller can be given per Central day (null = no limit)
  assignmentsPaused: boolean("assignments_paused").notNull().default(false),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const coEmployees = pgTable("co_employees", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeNo: text("employee_no").notNull(), // "E01" — shown to the caller and in reports
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  country: text("country"),
  timeZone: text("time_zone").notNull().default("America/Chicago"),
  campaignId: uuid("campaign_id"),
  cities: jsonb("cities").$type<string[]>().notNull().default([]),
  startsOn: text("starts_on"),
  endsOn: text("ends_on"),
  trialStatus: text("trial_status").notNull().default("in_trial"), // in_trial | approved | extended | ended
  status: text("status").notNull().default("active"), // active | suspended | revoked
  codeHash: text("code_hash"), // HMAC of the access number — used for sign-in
  codeEnc: text("code_enc"), // the access number, encrypted (AES-GCM) so an admin can see and resend it (owner, 2026-12-21)
  codeIssuedAt: timestamp("code_issued_at", { withTimezone: true }),
  codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
  firstLoginAt: timestamp("first_login_at", { withTimezone: true }),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  reviewNotes: text("review_notes"),
  noteQuality: text("note_quality"), // good | fair | needs_work
  createdBy: uuid("created_by"),
  // 2026-12-20 (owner): an owner working the calling list herself — her own caller record, opened from admin with
  // her Nearest sign-in (no access number). Null for hired callers.
  adminUserId: uuid("admin_user_id"),
  // 2026-12-21 (owner): spreadsheet callers' private call sheet link — /campaign-outreach/sheet/<token> always builds
  // the sheet from their CURRENT assignments. Only the sha256 is stored; sheet_link_enc keeps the link for admins to copy.
  sheetTokenHash: text("sheet_token_hash"),
  sheetLinkEnc: text("sheet_link_enc"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("co_employees_no_idx").on(t.employeeNo), uniqueIndex("co_employees_code_idx").on(t.codeHash), uniqueIndex("co_employees_admin_idx").on(t.adminUserId), uniqueIndex("co_employees_sheet_idx").on(t.sheetTokenHash)]);

export const coSessions = pgTable("co_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endedReason: text("ended_reason"), // logout | admin | expired | revoked | code_reset
}, (t) => [uniqueIndex("co_sessions_token_idx").on(t.tokenHash), index("co_sessions_emp_idx").on(t.employeeId, t.createdAt)]);

export const coLoginAttempts = pgTable("co_login_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  ip: text("ip").notNull(),
  employeeId: uuid("employee_id"),
  ok: boolean("ok").notNull(),
  reason: text("reason"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("co_login_attempts_ip_idx").on(t.ip, t.at)]);

export const coImports = pgTable("co_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  fileName: text("file_name").notNull(),
  fileHash: text("file_hash"),
  status: text("status").notNull().default("preview"), // preview | imported | cancelled
  headers: jsonb("headers").$type<string[]>().notNull().default([]),
  rows: jsonb("rows").$type<string[][]>().notNull().default([]), // raw file rows (kept for the preview + history)
  mapping: jsonb("mapping").$type<Record<string, number>>().notNull().default({}),
  summary: jsonb("summary").$type<Record<string, number>>(),
  errors: jsonb("errors").$type<{ row: number; reason: string; name?: string }[]>().notNull().default([]),
  uploadedBy: uuid("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  importedAt: timestamp("imported_at", { withTimezone: true }),
});

export const coBusinesses = pgTable("co_businesses", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  businessId: text("business_id").notNull(), // the file's business ID, else made by Nearest (DN-0001)
  importId: uuid("import_id"),
  name: text("name").notNull(),
  category: text("category"),
  street: text("street"), suite: text("suite"), city: text("city"), state: text("state"), zip: text("zip"), county: text("county"),
  phone: text("phone"), phoneNorm: text("phone_norm"), altPhone: text("alt_phone"),
  ownerName: text("owner_name"), contactPerson: text("contact_person"), email: text("email"), website: text("website"),
  instagram: text("instagram"), facebook: text("facebook"), notes: text("notes"), storeHours: text("store_hours"),
  original: jsonb("original").$type<Record<string, string>>().notNull().default({}), // exactly as imported, never changed
  dedupeKey: text("dedupe_key").notNull(),
  participation: text("participation").notNull().default("none"), // none | interested | confirmed | declined
  lastOutcome: text("last_outcome").notNull().default("not_contacted"),
  lastCallAt: timestamp("last_call_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  doNotContact: boolean("do_not_contact").notNull().default(false),
  closed: text("closed"), // temporary | permanent
  verifyStatus: text("verify_status").notNull().default("not_verified"), // not_verified | correct | needs_update | different_location | closed
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: uuid("verified_by"),
  assignedTo: uuid("assigned_to"), // ONE caller at a time
  assignedAt: timestamp("assigned_at", { withTimezone: true }),
  assignSeq: integer("assign_seq"), // order on the caller's list
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  confirmedBy: uuid("confirmed_by"), // employee
  confirmedReportId: uuid("confirmed_report_id"),
  confirmationNotes: text("confirmation_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("co_businesses_bid_idx").on(t.campaignId, t.businessId), uniqueIndex("co_businesses_dedupe_idx").on(t.campaignId, t.dedupeKey),
  index("co_businesses_assigned_idx").on(t.assignedTo, t.assignSeq), index("co_businesses_city_idx").on(t.campaignId, t.city)]);

export const coCorrections = pgTable("co_corrections", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessId: uuid("business_id").notNull(),
  kind: text("kind").notNull(), // correction | different_location | closed | admin_edit | participation_change | promo_change
  before: jsonb("before"),
  after: jsonb("after"),
  reason: text("reason"),
  employeeId: uuid("employee_id"),
  adminUserId: uuid("admin_user_id"),
  reportId: uuid("report_id"),
  status: text("status").notNull().default("pending"), // pending | accepted | rejected | applied
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("co_corrections_biz_idx").on(t.businessId, t.createdAt), index("co_corrections_status_idx").on(t.status)]);

export const coScripts = pgTable("co_scripts", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id"),
  title: text("title").notNull(),
  status: text("status").notNull().default("draft"), // draft | published | archived
  sections: jsonb("sections").$type<Record<string, string>>().notNull().default({}), // working copy
  publishedVersionId: uuid("published_version_id"),
  createdBy: uuid("created_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const coScriptVersions = pgTable("co_script_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  scriptId: uuid("script_id").notNull(),
  version: integer("version").notNull(),
  sections: jsonb("sections").$type<Record<string, string>>().notNull(),
  note: text("note"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("co_script_versions_idx").on(t.scriptId, t.version)]);

export const coCallReports = pgTable("co_call_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportNo: text("report_no").notNull(), // CR-20261215-0001
  clientKey: text("client_key").notNull(), // one per form — stops double submits
  businessId: uuid("business_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  employeeId: uuid("employee_id").notNull(),
  employeeName: text("employee_name").notNull(),
  calledAt: timestamp("called_at", { withTimezone: true }).notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  snapshot: jsonb("snapshot").$type<Record<string, string | null>>().notNull(), // business name/phone/address at the time
  verifyStatus: text("verify_status").notNull(),
  verifyDetails: jsonb("verify_details").$type<Record<string, string>>(),
  storeHours: text("store_hours"),
  contactName: text("contact_name"), contactPosition: text("contact_position"),
  decisionMaker: text("decision_maker"), altPhone: text("alt_phone"), preferredContact: text("preferred_contact"),
  contactEmail: text("contact_email"), bestTime: text("best_time"), availability: text("availability"),
  outcome: text("outcome").notNull(),
  placement: text("placement").notNull().default("not_discussed"), // approved | pending | declined | not_discussed
  placementDetails: jsonb("placement_details").$type<Record<string, string>>(),
  promo: text("promo").notNull().default("not_discussed"), // granted | pending | declined | not_discussed
  promoDetails: jsonb("promo_details").$type<Record<string, string>>(),
  notes: text("notes"),
  followUp: boolean("follow_up").notNull().default(false),
  callbackAt: timestamp("callback_at", { withTimezone: true }), // Central date + time → UTC
  followUpReason: text("follow_up_reason"), followUpPriority: text("follow_up_priority"),
  durationMin: integer("duration_min"), // EMPLOYEE-REPORTED (no phone service)
  scriptVersionId: uuid("script_version_id"),
  skipped: boolean("skipped").notNull().default(false),
}, (t) => [uniqueIndex("co_call_reports_key_idx").on(t.clientKey), uniqueIndex("co_call_reports_no_idx").on(t.reportNo),
  index("co_call_reports_biz_idx").on(t.businessId, t.submittedAt), index("co_call_reports_emp_idx").on(t.employeeId, t.submittedAt)]);

export const coFollowUps = pgTable("co_follow_ups", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessId: uuid("business_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  employeeId: uuid("employee_id"),
  reportId: uuid("report_id"),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  reason: text("reason"), contact: text("contact"), phone: text("phone"),
  priority: text("priority").notNull().default("normal"), // normal | high
  status: text("status").notNull().default("scheduled"), // scheduled | completed | rescheduled | cancelled  (due today / overdue are shown from due_at)
  completedAt: timestamp("completed_at", { withTimezone: true }),
  completedReportId: uuid("completed_report_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("co_follow_ups_emp_idx").on(t.employeeId, t.status, t.dueAt), index("co_follow_ups_biz_idx").on(t.businessId)]);

export const coPromotions = pgTable("co_promotions", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessId: uuid("business_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  status: text("status").notNull().default("not_authorized"), // not_authorized | pending | granted | review | approved | published | unpublished | withdrawn
  repName: text("rep_name"), repPosition: text("rep_position"), permissionDate: text("permission_date"),
  publicName: text("public_name"), street: text("street"), suite: text("suite"), city: text("city"), state: text("state"), zip: text("zip"),
  phone: text("phone"), website: text("website"), instagram: text("instagram"), facebook: text("facebook"),
  description: text("description"), preferences: text("preferences"),
  logoOk: boolean("logo_ok").notNull().default(false), storefrontOk: boolean("storefront_ok").notNull().default(false),
  interiorOk: boolean("interior_ok").notNull().default(false), providedPhotosOk: boolean("provided_photos_ok").notNull().default(false),
  imageUrl: text("image_url"), // admin-added logo/photo, only when the matching permission is on
  reportId: uuid("report_id"),
  reviewedBy: uuid("reviewed_by"), reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  supporterId: uuid("supporter_id"), // the community_supporters row it's published as
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("co_promotions_biz_idx").on(t.businessId)]);

export const coDeliveries = pgTable("co_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessId: uuid("business_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  status: text("status").notNull().default("awaiting"), // awaiting | scheduled | ready | delivered | placement_confirmed | rescheduled | unsuccessful | cancelled
  removalStatus: text("removal_status").notNull().default("active"), // active | required | scheduled | removed | unsuccessful
  scheduledDate: text("scheduled_date"), scheduledTime: text("scheduled_time"),
  assignedTo: text("assigned_to"), // delivery person's name
  notes: text("notes"), placementConfirmation: text("placement_confirmation"), photoUrl: text("photo_url"),
  removalInstructions: text("removal_instructions"), removalDate: text("removal_date"),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("co_deliveries_biz_idx").on(t.businessId)]);

// Target List (2026-12-22, owner): government, school and community organizations to pitch Nearest to, with the
// procurement office and the person in charge. Built-in research loads once (seed_key, src/lib/targets-data.ts); owners
// add, edit and track each one. Status "removed" hides a row (never hard-deleted, so it can't come back on a reload).
export const targetContacts = pgTable("target_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  grp: text("grp").notNull(), // K-12 | College | Education | City | County | State | Regional | Federal | Community
  org: text("org").notNull(),
  dept: text("dept"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  person: text("person"),
  title: text("title"), // the person's title + any extra contacts
  source: text("source"), // where the contact was found (link)
  status: text("status").notNull().default("new"), // new | contacted | follow_up | meeting | yes | not_now | removed
  notes: text("notes"),
  nextOn: text("next_on"), // follow-up day YYYY-MM-DD (Central)
  seedKey: text("seed_key"),
  addedBy: uuid("added_by").references(() => users.id),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("target_contacts_seed_idx").on(t.seedKey), index("target_contacts_grp_idx").on(t.grp, t.org)]);

/**
 * Model waitlist (2026-12-27, owner): non-students who want to be a model join a standby list from
 * "I am not a student" on the front page. No account needed. The main owner emails them a model call's link
 * when spots open to non-students (Admin → Free classes → Model waitlist).
 */
export const modelWaitlist = pgTable("model_waitlist", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(), // lowercased
  city: text("city").notNull(),
  state: text("state").notNull().default("TX"),
  ip: text("ip"),
  status: text("status").notNull().default("waiting"), // waiting | removed
  invitedAt: ts("invited_at"), // last time a model call link was emailed
  invites: integer("invites").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("model_waitlist_email_idx").on(t.email), index("model_waitlist_status_idx").on(t.status)]);

/* ── Counselors Outreach Corner / Nearest Hub (2026-12-27, owner) ──
 * Its own portal (usenearest.com/hub, saves to the phone as "Nearest Hub"). Employees sign in with an access number
 * only (same method as Campaign Outreach, separate employees). They add high schools, colleges and trade schools and the
 * counselors there — name, title, phone, email, days and office hours — plus extra people to contact and notes.
 * A school with one complete counselor contact becomes "Ready to contact" and the owners are told. */
export const hubEmployees = pgTable("hub_employees", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeNo: text("employee_no").notNull(), // "H01"
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull().default(""),
  email: text("email"),
  phone: text("phone"),
  status: text("status").notNull().default("active"), // active | paused | removed
  codeHash: text("code_hash"), // HMAC of the access number — sign-in
  codeEnc: text("code_enc"), // encrypted so an owner can see and resend it
  codeIssuedAt: timestamp("code_issued_at", { withTimezone: true }),
  notes: text("notes"),
  firstLoginAt: timestamp("first_login_at", { withTimezone: true }),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("hub_employees_no_idx").on(t.employeeNo), uniqueIndex("hub_employees_code_idx").on(t.codeHash)]);

export const hubSessions = pgTable("hub_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endedReason: text("ended_reason"),
}, (t) => [uniqueIndex("hub_sessions_token_idx").on(t.tokenHash), index("hub_sessions_employee_idx").on(t.employeeId)]);

export const hubLoginAttempts = pgTable("hub_login_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  ip: text("ip").notNull(),
  ok: boolean("ok").notNull(),
  employeeId: uuid("employee_id"),
  reason: text("reason"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hub_login_attempts_ip_idx").on(t.ip, t.at)]);

export const hubSchools = pgTable("hub_schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull().default("high_school"), // high_school | college | trade_school | other
  name: text("name").notNull(),
  district: text("district"), // ISD or college system
  street: text("street"),
  city: text("city"),
  state: text("state").notNull().default("TX"),
  zip: text("zip"),
  phone: text("phone"), // main office line
  website: text("website"),
  status: text("status").notNull().default("collecting"), // collecting | ready | not_interested
  readyAt: timestamp("ready_at", { withTimezone: true }), // first time it had a complete counselor contact
  readyNotifiedAt: timestamp("ready_notified_at", { withTimezone: true }),
  addedByEmployee: uuid("added_by_employee"),
  addedByAdmin: uuid("added_by_admin"),
  addedByName: text("added_by_name"),
  updatedByName: text("updated_by_name"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hub_schools_status_idx").on(t.status), index("hub_schools_city_idx").on(t.city)]);

export const hubContacts = pgTable("hub_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id").notNull(),
  position: integer("position").notNull().default(1), // 1 = main contact, 2 = second point of contact, …
  name: text("name"),
  title: text("title"), // Counselor, Lead counselor, College & career advisor…
  phone: text("phone"),
  phoneExt: text("phone_ext"),
  email: text("email"),
  days: jsonb("days").$type<string[]>().notNull().default([]), // Mon … Fri (+ Sat/Sun)
  hoursFrom: text("hours_from"), // "08:00" (24 h, Central)
  hoursTo: text("hours_to"),
  bestTime: text("best_time"),
  interest: text("interest").notNull().default("unknown"), // unknown | interested | maybe | not_interested
  notes: text("notes"),
  updatedByName: text("updated_by_name"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hub_contacts_school_idx").on(t.schoolId)]);

export const hubNotes = pgTable("hub_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id").notNull(),
  body: text("body").notNull(),
  authorName: text("author_name").notNull(),
  authorEmployee: uuid("author_employee"),
  authorAdmin: uuid("author_admin"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hub_notes_school_idx").on(t.schoolId)]);

export const hubSuggestions = pgTable("hub_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  body: text("body").notNull(),
  fromName: text("from_name").notNull(),
  fromKind: text("from_kind").notNull().default("employee"), // employee | owner | nearest
  status: text("status").notNull().default("open"), // open | planned | done | dismissed
  seedKey: text("seed_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("hub_suggestions_seed_idx").on(t.seedKey)]);

// ─── Nearest Founding Growth Partners (2026-12-30, owner spec; replaces the Black Card campaign as the growth plan) ───
// Private portal at /growth. Partners bring professionals and customers and earn from Nearest's booking fee on their
// completed, paid bookings (36 months per referred account). Money is integer cents. Rates are copied onto each referral
// when it's made, so changing the rules later never changes what an existing referral earns.
export const growthStates = pgTable("growth_states", {
  state: text("state").primaryKey(), // "TX"
  capacity: integer("capacity").notNull().default(100), // approved partners allowed in this state
  open: boolean("open").notNull().default(true),
  authorizedBy: uuid("authorized_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const growthInvites = pgTable("growth_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull(), // 48 hex
  label: text("label").notNull().default(""),
  email: text("email"), // optional: only this email may use it
  maxUses: integer("max_uses").notNull().default(1),
  uses: integer("uses").notNull().default(0),
  status: text("status").notNull().default("active"), // active | revoked
  expiresAt: ts("expires_at").notNull(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_invites_token_idx").on(t.token)]);

export const growthPartners = pgTable("growth_partners", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: bigserial("number", { mode: "number" }).notNull(), // GP-0001
  userId: uuid("user_id").notNull().references(() => users.id),
  legalFirst: text("legal_first").notNull(),
  legalLast: text("legal_last").notNull(),
  displayName: text("display_name").notNull(),
  email: text("email").notNull(),
  emailNorm: text("email_norm").notNull(),
  phone: text("phone").notNull(),
  phoneNorm: text("phone_norm").notNull(),
  dob: date("dob").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  zip: text("zip").notNull(),
  photoUrl: text("photo_url"), // private (served only through /api/growth/photo/[id])
  photoAccess: text("photo_access"),
  socials: jsonb("socials").$type<Record<string, string>>().notNull().default({}),
  website: text("website"),
  focus: text("focus").notNull().default("both"), // pro | customer | both
  status: text("status").notNull().default("pending"), // pending | waitlisted | approved | active | suspended | terminated | declined
  statusNote: text("status_note"),
  level: integer("level").notNull().default(1),
  levelSince: ts("level_since"),
  pendingLevel: integer("pending_level"), // promotion approved by Nearest, waiting for the partner's signature
  code: text("code"), // their link code (set at approval)
  inviteId: uuid("invite_id"),
  invitedByPartnerId: uuid("invited_by_partner_id"),
  approvedAt: ts("approved_at"),
  approvedBy: uuid("approved_by"),
  activatedAt: ts("activated_at"), // signed everything → links on (partnership start date)
  suspendedAt: ts("suspended_at"),
  terminatedAt: ts("terminated_at"),
  forfeitUnpaid: boolean("forfeit_unpaid").notNull().default(false),
  photoPromoOk: boolean("photo_promo_ok").notNull().default(false),
  photoPromoAt: ts("photo_promo_at"),
  stripeAccountId: text("stripe_account_id"),
  payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
  payoutDestination: text("payout_destination"),
  payoutDue: integer("payout_due").notNull().default(0), // Stripe items still needed for verification
  notify: jsonb("notify").$type<{ referrals?: boolean; statements?: boolean }>().notNull().default({}),
  ip: text("ip"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("growth_partners_user_idx").on(t.userId),
  uniqueIndex("growth_partners_email_idx").on(t.emailNorm),
  uniqueIndex("growth_partners_phone_idx").on(t.phoneNorm),
  uniqueIndex("growth_partners_code_idx").on(t.code),
  index("growth_partners_status_idx").on(t.status),
]);

// One row per referred account, ever. Never moved to another partner except by the main owner (logged).
export const growthReferrals = pgTable("growth_referrals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  partnerId: uuid("partner_id").notNull().references(() => growthPartners.id),
  side: text("side").notNull(), // pro | customer
  accountKind: text("account_kind").notNull(), // professional | student | customer
  rateCents: integer("rate_cents").notNull(), // locked at the time of the referral
  level: integer("level").notNull(),
  firstPaidAt: ts("first_paid_at"), // first qualifying completed paid booking → the 36 months start
  endsAt: ts("ends_at"),
  status: text("status").notNull().default("active"), // active | fraud | removed
  statusNote: text("status_note"),
  endingNoticeAt: ts("ending_notice_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_referrals_user_idx").on(t.userId), index("growth_referrals_partner_idx").on(t.partnerId)]);

export const growthLinkClicks = pgTable("growth_link_clicks", {
  partnerId: uuid("partner_id").notNull(),
  kind: text("kind").notNull(), // p | c | i
  day: text("day").notNull(),
  clicks: integer("clicks").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.partnerId, t.kind, t.day] })]);

// Transaction-level ledger. kind commission = earned on a booking; reversal = takes back a commission already paid;
// adjustment = a correction the main owner made (with reason). One commission per booking per side, ever.
export const growthCommissions = pgTable("growth_commissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => growthPartners.id),
  referralId: uuid("referral_id"),
  bookingId: uuid("booking_id"),
  bookingNumber: integer("booking_number"),
  kind: text("kind").notNull().default("commission"), // commission | reversal | adjustment
  side: text("side").notNull(), // pro | customer | adjustment
  amountCents: integer("amount_cents").notNull(),
  rateCents: integer("rate_cents").notNull().default(0),
  feeCents: integer("fee_cents").notNull().default(0),
  earnedAt: ts("earned_at").notNull(),
  availableAt: ts("available_at").notNull(),
  status: text("status").notNull().default("pending"), // pending | available | paid | reversed | held
  payoutId: uuid("payout_id"),
  reason: text("reason"),
  reversedAt: ts("reversed_at"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("growth_commissions_booking_idx").on(t.bookingId, t.side, t.kind),
  index("growth_commissions_partner_idx").on(t.partnerId, t.status),
]);

export const growthPayouts = pgTable("growth_payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => growthPartners.id),
  period: text("period").notNull(), // YYYY-MM (the 15th it was scheduled for)
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("awaiting_approval"), // awaiting_approval | sending | sent | failed | cancelled
  transferId: text("transfer_id"),
  failure: text("failure"),
  approvedBy: uuid("approved_by"),
  approvedAt: ts("approved_at"),
  sentAt: ts("sent_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_payouts_period_idx").on(t.partnerId, t.period), index("growth_payouts_status_idx").on(t.status)]);

// Every agreement version ever published. Signed versions are never changed or replaced.
export const growthDocs = pgTable("growth_docs", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),
  version: text("version").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  required: boolean("required").notNull().default(true),
  material: boolean("material").notNull().default(true), // a material change → partners sign again
  status: text("status").notNull().default("published"), // draft | published | retired
  publishedAt: ts("published_at"),
  publishedBy: uuid("published_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_docs_key_version_idx").on(t.key, t.version)]);

export const growthSignatures = pgTable("growth_signatures", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => growthPartners.id),
  docId: uuid("doc_id").notNull().references(() => growthDocs.id),
  docKey: text("doc_key").notNull(),
  version: text("version").notNull(),
  printedName: text("printed_name").notNull(),
  signature: text("signature").notNull(), // PNG data URL of the drawn signature
  consent: text("consent").notNull(),
  bodyHash: text("body_hash").notNull(), // sha256 of the exact text signed
  ip: text("ip"),
  userAgent: text("user_agent"),
  clerkUserId: text("clerk_user_id"),
  signedAt: ts("signed_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_signatures_doc_idx").on(t.partnerId, t.docId)]);

export const growthNotices = pgTable("growth_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => growthPartners.id),
  ref: text("ref").notNull(), // de-dupe key
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("growth_notices_ref_idx").on(t.partnerId, t.ref)]);

export const growthMaterials = pgTable("growth_materials", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  fileUrl: text("file_url").notNull(),
  fileName: text("file_name").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ── Client consent forms (2026-12-31, owner): a pro turns on ready-made intake/consent forms (facials, waxing, lashes,
// brows, hair chemical) per service and can add their own questions. The client signs before check-in; under 18 a parent
// signs by email. Answers are private health information: only the booking's pro and Nearest admins can open them.
export const consentForms = pgTable("consent_forms", {
  id: uuid("id").primaryKey().defaultRandom(),
  proId: uuid("pro_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  templateKey: text("template_key").notNull(), // facial | waxing | lashes | brows | hair_chemical | custom
  title: text("title").notNull(),
  active: boolean("active").notNull().default(false),
  services: jsonb("services").$type<string[]>().notNull().default([]), // service names (menus are replaced on save, so names, not ids)
  extra: jsonb("extra").$type<{ id: string; text: string }[]>().notNull().default([]),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("consent_forms_pro_tpl_idx").on(t.proId, t.templateKey)]);

export const consentResponses = pgTable("consent_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  formId: uuid("form_id").references(() => consentForms.id, { onDelete: "set null" }),
  proId: uuid("pro_id").notNull(),
  clientId: uuid("client_id").notNull(),
  templateKey: text("template_key").notNull(),
  title: text("title").notNull(),
  version: text("version").notNull(),
  answers: jsonb("answers").$type<{ id: string; q: string; yes: boolean | null; detail: string }[]>().notNull().default([]),
  agreed: jsonb("agreed").$type<string[]>().notNull().default([]),
  status: text("status").notNull().default("signed"), // pending_guardian | signed
  signer: text("signer").notNull().default("self"), // self | guardian
  signerName: text("signer_name"),
  signerRelationship: text("signer_relationship"),
  signature: text("signature"),
  signedAt: ts("signed_at"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  guardianEmail: text("guardian_email"),
  guardianTokenHash: text("guardian_token_hash"),
  guardianSentAt: ts("guardian_sent_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("consent_responses_booking_form_idx").on(t.bookingId, t.formId), index("consent_responses_client_idx").on(t.clientId)]);

// ── Home page analytics (2027-01-01, owner spec "Nearest Homepage — Brand Identity"): first-party, no ad cookies.
// One row per visit / door pick; sid = random cookie nearest_home (90 days); user_id filled when that visitor creates an account.
export const homeEvents = pgTable("home_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  sid: text("sid").notNull(),
  kind: text("kind").notNull(), // visit | pick
  door: text("door"), // student | public | pro (picks only)
  variant: text("variant").notNull(), // photo | classic (the design shown — A/B)
  userId: uuid("user_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("home_events_sid_idx").on(t.sid), index("home_events_created_idx").on(t.createdAt)]);
