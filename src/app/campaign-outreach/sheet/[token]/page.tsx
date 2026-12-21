import { sql } from "drizzle-orm";
import { db } from "@/db";
import { employeeBySheetToken } from "@/lib/co/sheet-link";
import { SheetUpload } from "@/components/co/CallSheet";
import { uploadMySheet } from "@/app/campaign-outreach/sheet-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My call sheet · Nearest", robots: { index: false, follow: false } };

/** A spreadsheet caller's private page: download the latest sheet (always their current list) and send it back. */
export default async function MySheet({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const e = await employeeBySheetToken(token);
  if (!e) return (
    <main className="wrap col g12" style={{ maxWidth: 560, margin: "0 auto", padding: "40px 18px" }}>
      <img src="/brand/nearest-wordmark.png" alt="Nearest" style={{ height: 28, width: "auto", alignSelf: "flex-start" }} />
      <section className="card col g8"><span className="b">This call sheet link isn&apos;t active</span><span className="small muted">Ask Nearest for a new link.</span></section>
    </main>
  );
  const c = (await db.execute(sql`select count(*)::int total,
      count(*) filter (where not exists (select 1 from co_call_reports r where r.business_id = b.id and r.employee_id = ${e.id}))::int fresh,
      max(b.assigned_at) last
    from co_businesses b where b.assigned_to = ${e.id}`)).rows[0] as { total: number; fresh: number; last: string | null };
  const last = c.last ? new Date(c.last).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
  return (
    <main className="wrap col g12" style={{ maxWidth: 560, margin: "0 auto", padding: "40px 18px" }}>
      <img src="/brand/nearest-wordmark.png" alt="Nearest" style={{ height: 28, width: "auto", alignSelf: "flex-start" }} />
      <h1 style={{ margin: 0 }}>Hi {e.firstName}, here&apos;s your call sheet</h1>
      <section className="card col g8">
        <span className="b">{c.total} business{c.total === 1 ? "" : "es"} assigned to you</span>
        <span className="small muted">{c.fresh} not called yet{last ? ` · last added ${last} (Texas time)` : ""}</span>
        <a className="btn" href={`/campaign-outreach/sheet/${token}/file`}>Download my latest call sheet (Excel)</a>
        <span className="xs muted">This link always gives you your current list — any businesses Nearest assigns you are added automatically. Fill in the yellow columns; the Start here tab explains each one.</span>
      </section>
      <section className="card col g8">
        <span className="b">Send back your finished sheet</span>
        <span className="xs muted">Upload the filled-in file here. Every row with a call result is saved. Uploading the same rows again won&apos;t double anything. Tip: upload your finished sheet before downloading a new one, so your notes carry over.</span>
        <SheetUpload fields={{ token }} upload={uploadMySheet} label="Upload my finished sheet" />
      </section>
      <span className="xs muted">Please keep this link private — anyone with it can see your list.</span>
    </main>
  );
}
