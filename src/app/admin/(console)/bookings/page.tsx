import Link from "next/link";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, bookings, users, professionalProfiles } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { bookingCode, expireStaleHolds } from "@/lib/bookings";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { howBooked, howPaid, STATUS_LABEL, STATUS_TAG } from "@/lib/booking-details";

export const metadata = { title: "Bookings" };
export const dynamic = "force-dynamic";

const STATUSES = ["requested", "pending_payment", "confirmed", "completed", "cancelled_student", "cancelled_pro", "expired"];

export default async function Bookings({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; door?: string; when?: string }> }) {
  await requireAdmin();
  await expireStaleHolds();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const student = alias(users, "student");
  const pro = alias(users, "pro_user");
  const where: SQL[] = [];
  if (sp.status && STATUSES.includes(sp.status)) where.push(sql`${bookings.status} = ${sp.status}`);
  if (sp.door === "student" || sp.door === "partner") where.push(eq(bookings.channel, sp.door));
  if (sp.when === "upcoming") where.push(sql`${bookings.startsAt} >= now()`);
  if (sp.when === "past") where.push(sql`${bookings.startsAt} < now()`);
  if (q) {
    const like = `%${q}%`;
    const num = Number(q.replace(/\D/g, ""));
    where.push(or(ilike(student.firstName, like), ilike(student.lastName, like), ilike(student.email, like), ilike(professionalProfiles.businessName, like), ilike(pro.firstName, like), ilike(bookings.serviceName, like), ...(num ? [eq(bookings.number, num)] : []))!);
  }
  const [rows, counts] = await Promise.all([
    db.select({ b: bookings, sf: student.firstName, sl: student.lastName, sType: student.accountType, biz: professionalProfiles.businessName, pf: pro.firstName, pl: pro.lastName })
      .from(bookings).innerJoin(student, eq(student.id, bookings.studentId)).innerJoin(pro, eq(pro.id, bookings.proId))
      .leftJoin(professionalProfiles, eq(professionalProfiles.userId, bookings.proId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(bookings.createdAt)).limit(300),
    db.select({ status: bookings.status, n: sql<number>`count(*)::int` }).from(bookings).groupBy(bookings.status),
  ]);
  const c = (s: string) => counts.find((x) => x.status === s)?.n ?? 0;
  return (
    <>
      <AdminHead eyebrow={`${rows.length} shown (newest first)`} title="Bookings" />
      <div className="kpis k6">
        {[["Requests", "requested"], ["Awaiting payment", "pending_payment"], ["Confirmed", "confirmed"], ["Completed", "completed"], ["Cancelled", "cancelled_student"], ["Not completed", "expired"]].map(([l, k]) => (
          <Link key={k} href={`/admin/bookings?status=${k}`} className="card" style={{ padding: 12, gap: 2 }}><span className="xs muted">{l}</span><span className="stat s">{k === "cancelled_student" ? c(k) + c("cancelled_pro") : c(k)}</span></Link>
        ))}
      </div>
      <form className="card" method="get" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
        <label className="field" style={{ flex: "2 1 220px" }}><span>Search</span><input name="q" defaultValue={q} placeholder="Client, professional, service or booking #" /></label>
        <label className="field" style={{ flex: "1 1 150px" }}><span>Status</span>
          <select name="status" defaultValue={sp.status ?? ""}><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
        <label className="field" style={{ flex: "1 1 150px" }}><span>Booked through</span>
          <select name="door" defaultValue={sp.door ?? ""}><option value="">Both</option><option value="student">Student app</option><option value="partner">Partner page</option></select></label>
        <label className="field" style={{ flex: "1 1 130px" }}><span>When</span>
          <select name="when" defaultValue={sp.when ?? ""}><option value="">Any time</option><option value="upcoming">Upcoming</option><option value="past">Past</option></select></label>
        <button className="btn sm" type="submit">Show</button>
        {(q || sp.status || sp.door || sp.when) && <Link className="link small" href="/admin/bookings">Clear</Link>}
      </form>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Booking</th><th>Client</th><th>Professional</th><th>Service</th><th>When</th><th>Where</th><th>How booked</th><th>How paid</th><th>Total</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="empty" colSpan={11}>No bookings match.</td></tr>}
            {rows.map(({ b, sf, sl, sType, biz, pf, pl }) => (
              <tr key={b.id}>
                <td className="num"><Link className="link" href={`/admin/bookings/${b.id}`}>{bookingCode(b.number)}</Link></td>
                <td>{sf} {sl}<div className="xs muted">{sType === "customer" ? "Partner client" : "Student"}</div></td>
                <td>{biz || `${pf ?? ""} ${pl ?? ""}`}</td>
                <td>{b.serviceName}</td>
                <td>{fmtDate(b.startsAt)} {fmtTime(b.startsAt)}</td>
                <td>{b.locationType === "student" ? "Pro travels" : "Client comes"}</td>
                <td className="small">{howBooked(b).join(" · ")}</td>
                <td className="small">{howPaid(b).join(" · ")}</td>
                <td>{money(b.chargedCents + b.creditProCents + b.creditGeneralCents)}</td>
                <td><span className={`tag ${STATUS_TAG[b.status] ?? ""}`}>{STATUS_LABEL[b.status] ?? b.status}</span></td>
                <td><Link className="link small" href={`/admin/bookings/${b.id}`}>All details</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
