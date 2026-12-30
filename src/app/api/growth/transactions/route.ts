import { desc, eq, ne, and } from "drizzle-orm";
import { db, growthCommissions } from "@/db";
import { downloadPartner } from "@/lib/growth/access";
import { COMMISSION_STATUS } from "@/lib/growth/rules";
import { bookingCode } from "@/lib/bookings";

const cell = (v: string | number) => { const s = String(v); const t = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Every commission line as a spreadsheet (CSV). */
export async function GET(req: Request) {
  const p = await downloadPartner(new URL(req.url).searchParams.get("partner"));
  if (!p) return new Response("Not found", { status: 404 });
  const list = await db.select().from(growthCommissions).where(and(eq(growthCommissions.partnerId, p.id), ne(growthCommissions.amountCents, 0))).orderBy(desc(growthCommissions.earnedAt));
  const head = ["Date (Central)", "Booking", "Type", "Side", "Rate", "Amount", "Status", "Available on", "Note"];
  const lines = list.map((c) => [
    c.earnedAt.toLocaleString("en-US", { timeZone: "America/Chicago" }), c.bookingNumber ? bookingCode(c.bookingNumber) : "", c.kind, c.side,
    (c.rateCents / 100).toFixed(2), (c.amountCents / 100).toFixed(2), COMMISSION_STATUS[c.status] ?? c.status, c.availableAt.toLocaleDateString("en-US", { timeZone: "America/Chicago" }), c.reason ?? "",
  ].map(cell).join(","));
  return new Response("\ufeff" + [head.join(","), ...lines].join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="nearest-commissions.csv"`, "cache-control": "private, no-store" } });
}
