import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, studentProfiles } from "@/db";
import { requirePro } from "@/lib/pro";
import { Icon } from "@/components/Icon";
import { addStudentSide } from "@/app/pro/student-side-actions";

export const metadata = { title: "I'm also a student" };

/** A professional who is also in school adds a Student side to the same login (2026-12-31). */
export default async function StudentSidePage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { user, viewer } = await requirePro({ self: true });
  const { err } = await searchParams;
  const profile = user.alsoStudentAt ? await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, user.id) }) : null;
  return (
    <div className="scr">
      <div className="body">
        <Link className="link small" href="/pro/business">← Back to Menu</Link>
        <h1 className="disp h1">I&apos;m also a student</h1>
        {viewer.admin ? (
          <div className="card small"><span>Owners already browse and book as customers from Choose workspace.</span></div>
        ) : user.alsoStudentAt ? (
          <div className="card" style={{ gap: 10 }}>
            <b>Your Student side is on this login</b>
            <span className="small muted">{profile?.verificationStatus === "verified" ? "You're verified as a student. Switch any time — your business and your student bookings stay separate." : "Finish verifying you're a student to book. Your business keeps working the whole time."}</span>
            <Link className="btn" href={profile?.verificationStatus === "verified" ? "/home" : "/verify"}>{profile?.verificationStatus === "verified" ? "Book as a student" : "Finish verifying"}</Link>
          </div>
        ) : (
          <form action={addStudentSide} className="card" style={{ gap: 12 }}>
            <p className="small">In school yourself? Add a Student side to this same login — no second account or email. You&apos;ll book other professionals at student prices, use Model Calls, cards and vouchers like any student.</p>
            <div className="col" style={{ gap: 6 }}>
              {["Verify you're a student the same way every student does: your school, then your school email code or your school ID with a live selfie.", "Under 18? Your parent or guardian approves by email before you can book.", "Switch between My business and Book as a student any time.", "You can never book your own services, and student rewards still count once per person.", "Your payouts and earnings stay on your business side; what you book as a student stays on your student side."].map((t) => (
                <span key={t} className="row small" style={{ gap: 8, alignItems: "flex-start" }}><Icon name="check" size="s" />{t}</span>
              ))}
            </div>
            <label className="check"><input type="checkbox" name="confirm" required /><span className="small">I&apos;m currently a student.</span></label>
            {err === "confirm" && <p className="err">Tick the box to continue.</p>}
            <button className="btn">Add my Student side</button>
          </form>
        )}
      </div>
    </div>
  );
}
