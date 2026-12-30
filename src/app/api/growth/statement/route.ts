import { and, eq, sql } from "drizzle-orm";
import { db, growthCommissions } from "@/db";
import { downloadPartner } from "@/lib/growth/access";
import { statementPdf } from "@/lib/growth/pdf";
import { usd, partnerNo, COMMISSION_STATUS } from "@/lib/growth/rules";
import { bookingCode } from "@/lib/bookings";

const TZ = "America/Chicago";

/** Monthly earnings statement PDF (?month=YYYY-MM). Booking numbers and amounts only — never customer details. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const month = u.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response("Not found", { status: 404 });
  const p = await downloadPartner(u.searchParams.get("partner"));
  if (!p) return new Response("Not found", { status: 404 });
  const list = await db.select().from(growthCommissions)
    .where(and(eq(growthCommissions.partnerId, p.id), sql`to_char(${growthCommissions.earnedAt} at time zone ${TZ}, 'YYYY-MM') = ${month}`, sql`${growthCommissions.amountCents} <> 0`))
    .orderBy(growthCommissions.earnedAt);
  const sum = (f: (s: string) => boolean) => list.filter((c) => f(c.status)).reduce((a, c) => a + c.amountCents, 0);
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: TZ });
  const bytes = await statementPdf({
    partnerName: `${p.legalFirst} ${p.legalLast}`, partnerNo: partnerNo(p.number), month: label,
    totals: [["Earned this month", usd(sum((s) => s !== "reversed"))], ["Reversed", usd(list.filter((c) => c.status === "reversed").reduce((a, c) => a + c.amountCents, 0))], ["Paid so far from this month", usd(sum((s) => s === "paid"))]],
    lines: list.map((c) => ({
      date: c.earnedAt.toLocaleDateString("en-US", { timeZone: TZ }), ref: c.bookingNumber ? bookingCode(c.bookingNumber) : c.kind === "adjustment" ? "Adjustment" : "—",
      side: c.side === "pro" ? "Professional" : c.side === "customer" ? "Customer" : "Adjustment", status: c.kind === "reversal" ? "Taken back" : COMMISSION_STATUS[c.status] ?? c.status, amount: usd(c.amountCents),
    })),
  });
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="nearest-statement-${month}.pdf"`, "cache-control": "private, no-store" } });
}
