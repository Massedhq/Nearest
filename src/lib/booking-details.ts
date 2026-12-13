import type { bookings } from "@/db";
import { money } from "./time";

// Plain-word summaries of a booking for Admin → Bookings (list + All details).
type B = typeof bookings.$inferSelect;

export const STATUS_LABEL: Record<string, string> = {
  requested: "Request — waiting for the pro",
  pending_payment: "Waiting for payment",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled_student: "Cancelled by client",
  cancelled_pro: "Cancelled by pro",
  expired: "Not completed",
};
export const STATUS_TAG: Record<string, string> = { requested: "warn", pending_payment: "warn", confirmed: "ok", completed: "", cancelled_student: "bad", cancelled_pro: "bad", expired: "" };

/** How it was booked: which door, what kind, and any special path. */
export function howBooked(b: B) {
  const out = [b.channel === "partner" ? "Partner page" : "Student app"];
  if (b.campaignEntryId) out.push("Launch campaign reward");
  else if (b.modelCallId) out.push("Model Call");
  else if (b.customOfferId) out.push("Custom booking link");
  else out.push("Service");
  if (b.bundleId) out.push("Bundle Me");
  if (b.isRequest) out.push("Request (pro accepts)");
  else out.push("Instant booking");
  if (b.addons?.length) out.push(`${b.addons.length} add-on${b.addons.length > 1 ? "s" : ""}`);
  return out;
}

/** How it was paid, part by part. */
export function howPaid(b: B) {
  const out: string[] = [];
  if (b.chargedCents > 0) out.push(`Card ${money(b.chargedCents)}`);
  if (b.cardCents > 0) out.push(`Nearest Card ${money(b.cardCents)}`);
  const general = b.creditGeneralCents - b.cardCents;
  if (general > 0) out.push(`Nearest credit ${money(general)}`);
  if (b.creditProCents > 0) out.push(`Credit with this pro ${money(b.creditProCents)}`);
  if (b.inviteDiscountCents > 0) out.push(`Invite reward −${money(b.inviteDiscountCents)}`);
  if (b.balanceDueCents > 0) out.push(`${money(b.balanceDueCents)} due at the appointment`);
  if (b.campaignEntryId) out.push("$0 — campaign reward");
  if (!out.length) out.push(b.status === "requested" || b.status === "pending_payment" ? "Not paid yet" : "Nothing paid");
  return out;
}
