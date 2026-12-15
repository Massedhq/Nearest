/**
 * Campaign Outreach CRM — shared lists (safe for the browser). See the CAMPAIGN OUTREACH CRM block in src/db/schema.ts.
 */
export const CAMPAIGN_STATUS: Record<string, string> = { draft: "Draft", active: "Active", paused: "Paused", completed: "Completed", archived: "Archived" };

export const OUTCOMES: Record<string, string> = {
  not_contacted: "Not contacted", no_answer: "No answer", owner_unavailable: "Owner unavailable",
  spoke_employee: "Spoke with employee", spoke_manager: "Spoke with manager", spoke_owner: "Spoke with owner",
  interested: "Interested", confirmed: "Confirmed participant", follow_up: "Follow-up required", declined: "Declined",
  wrong_number: "Wrong number", temp_closed: "Business temporarily closed", perm_closed: "Business permanently closed",
  do_not_contact: "Do not contact",
};
/** Outcomes where nobody (or no real contact) was reached — no contact name needed. */
export const NO_CONTACT = new Set(["not_contacted", "no_answer", "wrong_number", "perm_closed", "temp_closed"]);
/** Outcomes that count as a decision-maker reached. */
export const DECISION_MAKER = new Set(["spoke_owner", "confirmed"]);
export const OUTCOME_TONE: Record<string, "good" | "warn" | "bad" | "plain"> = {
  confirmed: "good", interested: "good", spoke_owner: "good", follow_up: "warn", owner_unavailable: "warn", spoke_manager: "warn", spoke_employee: "warn",
  no_answer: "plain", not_contacted: "plain", declined: "bad", wrong_number: "bad", temp_closed: "warn", perm_closed: "bad", do_not_contact: "bad",
};

export const POSITIONS: Record<string, string> = { owner: "Owner", manager: "Manager", employee: "Employee", authorized: "Authorized representative", unknown: "Unknown" };
export const VERIFY: Record<string, string> = {
  not_verified: "Not verified", correct: "Address and business information are correct", needs_update: "Information needs updating",
  different_location: "Different participating location provided", closed: "Business permanently closed",
};
export const PLACEMENT: Record<string, string> = { approved: "Yes — approved", pending: "Pending owner approval", declined: "No — declined", not_discussed: "Not discussed" };
export const PROMO_ANSWER: Record<string, string> = { granted: "Yes — permission granted", pending: "Pending owner approval", declined: "No — location participation only", not_discussed: "Not discussed" };
export const PROMO_STATUS: Record<string, string> = {
  not_authorized: "Not authorized", pending: "Permission pending", granted: "Permission granted", review: "Awaiting administrator review",
  approved: "Approved for publication", published: "Published", unpublished: "Unpublished", withdrawn: "Permission withdrawn",
};
export const DELIVERY: Record<string, string> = {
  awaiting: "Awaiting scheduling", scheduled: "Delivery scheduled", ready: "Ready for delivery", delivered: "Delivered",
  placement_confirmed: "Placement confirmed", rescheduled: "Delivery rescheduled", unsuccessful: "Delivery unsuccessful", cancelled: "Cancelled",
};
export const REMOVAL: Record<string, string> = { active: "Materials active", required: "Removal required", scheduled: "Removal scheduled", removed: "Materials removed", unsuccessful: "Removal unsuccessful" };
export const FOLLOW_STATUS: Record<string, string> = { scheduled: "Scheduled", due_today: "Due today", overdue: "Overdue", completed: "Completed", rescheduled: "Rescheduled", cancelled: "Cancelled" };
export const TRIAL: Record<string, string> = { in_trial: "In trial", approved: "Trial approved", extended: "Trial extended", ended: "Ended" };
export const EMP_STATUS: Record<string, string> = { active: "Active", suspended: "Suspended", revoked: "Access revoked" };
export const PARTICIPATION: Record<string, string> = { none: "Not yet", interested: "Interested", confirmed: "Confirmed participant", declined: "Declined" };
export const CONTACT_METHODS = ["Phone", "Text", "Email", "In person"];
export const PLACE_SPOTS: Record<string, string> = { countertop: "Countertop", entrance: "Entrance", checkout: "Checkout area", other: "Other" };

/** Script sections (in order). */
export const SCRIPT_SECTIONS: { key: string; label: string }[] = [
  { key: "intro", label: "Initial introduction" },
  { key: "owner", label: "Speaking with an owner" },
  { key: "manager", label: "Speaking with a manager" },
  { key: "employee", label: "Speaking with an employee" },
  { key: "campaign", label: "Explaining the campaign" },
  { key: "requirements", label: "Explaining participation requirements" },
  { key: "promotion", label: "Explaining complimentary business promotion" },
  { key: "faq", label: "Frequently asked questions" },
  { key: "objections", label: "Handling objections" },
  { key: "confirm", label: "Confirming participation" },
  { key: "followup", label: "Follow-up conversations" },
  { key: "closing", label: "Closing the conversation" },
];

/** Import fields → label + the header words that map to them automatically. */
export const IMPORT_FIELDS: { key: string; label: string; match: RegExp; required?: boolean }[] = [
  { key: "businessId", label: "Unique business ID", match: /^(business\s*id|id|unique.*id|record\s*id)$/i },
  { key: "campaign", label: "Campaign name", match: /^campaign/i },
  { key: "name", label: "Business name", match: /^(business\s*name|shop|shop\s*\/?\s*restaurant|name|business|company)$/i, required: true },
  { key: "category", label: "Business category", match: /^(category|type|business\s*category)$/i },
  { key: "street", label: "Street address", match: /^(street|street\s*address|address|address\s*1|complete.*address)$/i },
  { key: "suite", label: "Suite or unit", match: /^(suite|unit|suite.*unit|address\s*2)$/i },
  { key: "city", label: "City", match: /^(city|city\s*\/\s*town|town)$/i },
  { key: "state", label: "State", match: /^(state|st)$/i },
  { key: "zip", label: "ZIP code", match: /^(zip|zip\s*code|postal|postal\s*code)$/i },
  { key: "county", label: "County", match: /^county$/i },
  { key: "phone", label: "Business telephone", match: /^(phone|telephone|business\s*phone|phone\s*number|business\s*telephone.*)$/i },
  { key: "altPhone", label: "Alternative telephone", match: /^(alt.*phone|alternative.*|phone\s*2|second.*phone)$/i },
  { key: "ownerName", label: "Owner name", match: /^owner(\s*name)?$/i },
  { key: "contactPerson", label: "Contact person", match: /^(contact|contact\s*person|contact\s*name)$/i },
  { key: "email", label: "Business email", match: /^(email|e-mail|business\s*email)$/i },
  { key: "website", label: "Website", match: /^(website|web|url|site)$/i },
  { key: "instagram", label: "Instagram", match: /^instagram/i },
  { key: "facebook", label: "Facebook", match: /^facebook/i },
  { key: "notes", label: "Existing notes", match: /^(notes?|comments?)$/i },
  { key: "participation", label: "Existing participation status", match: /^(participation|status|participation\s*status)$/i },
  { key: "assignedEmployee", label: "Assigned employee", match: /^(assigned|assigned\s*employee|employee|caller)$/i },
];

export const NA = "Not Available";
export const DEFAULT_TALKING_POINTS = [
  "Participation is completely free.",
  "Businesses are not required to purchase anything.",
  "Businesses are not required to sell anything.",
  "Businesses are not required to collect payments.",
  "Businesses are not required to become Nearest vendors.",
  "Businesses simply serve as campaign stopping locations.",
  "Nearest provides a small campaign display.",
  "The display requires minimal space.",
  "The business chooses where the materials are placed.",
  "Nearest handles material delivery.",
  "Nearest handles material removal.",
  "Staff receive simple card-release instructions.",
  "Staff provide the designated PIN when releasing a card according to campaign instructions.",
  "All other campaign questions are directed to the provided QR code.",
  "Complimentary business promotion is available with permission.",
  "Promotional participation is optional.",
];

/** Digits only, US 10-digit; "" when it isn't a real phone number. */
export function normPhone(v: string | null | undefined) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? d : "";
}
export const prettyPhone = (d: string) => (d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d);
export const fullAddress = (b: { street?: string | null; suite?: string | null; city?: string | null; state?: string | null; zip?: string | null }) =>
  [[b.street, b.suite].filter(Boolean).join(" "), b.city, [b.state, b.zip].filter(Boolean).join(" ")].filter((x) => x && String(x).trim()).join(", ");
