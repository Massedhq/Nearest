import "server-only";
import { randomInt } from "crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** A brand-new 16-digit Nearest voucher number (8877 + 12 random digits) used by no card and no campaign. Not a payment card number. */
export async function newCampaignNumber() {
  for (let i = 0; i < 50; i++) {
    const n = `8877${Array.from({ length: 12 }, () => randomInt(10)).join("")}`;
    const used = (await db.execute(sql`select 1 from nearest_cards where number = ${n} union all select 1 from nearest_card_batches where shared_number = ${n} limit 1`)).rows.length;
    if (!used) return n;
  }
  throw new Error("Couldn't make a new number — try again.");
}

/** "2027-12" → end of that month; blank → end of the month a year from now. */
export function validThruOrYear(ym: string, endOfMonth: (ym: string) => Date | null) {
  if (ym) return endOfMonth(ym);
  const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() + 1);
  return endOfMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
}
