import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { db, classHolds, classDates, classSeries, users, studentProfiles, professionalProfiles, schools, cities } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { waiverFor, dayLabel, checkinOf, inviteesOf, titleFor } from "@/lib/class-series";
import { WAIVER_SECTIONS } from "@/lib/class-waiver";
import { resendWaiverAdmin } from "@/app/admin/series-actions";
import { fmtTime, money } from "@/lib/time";

export const metadata = { title: "Free class sign-up" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { held: "Seat held — finishing verification", ready: "Ready — 24 hours to sign up", waiver: "Waiting on the parent/guardian waiver", signed: "Signed up", standby: "On standby (students first)", released: "Released", given_up: "Gave up their spot", cancelled: "Date cancelled" };
const VERIFY: Record<string, string> = { unverified: "Not verified yet", pending: "Sent — waiting for review", manual_review: "In the Verification Queue", verified: "Verified", rejected: "Sent back" };
const VIA: Record<string, string> = { student: "brought a student", pro: "brought a hairstylist", open: "a model spot opened 7 days before" };
const age = (dob: string | null) => { if (!dob) return null; const d = new Date(`${dob}T12:00:00Z`); const n = new Date(); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--; return a; };

/** Main owner: everyone who signs up for a free class — who they are, their verification, their seat and their waiver (2026-12-27). */
export default async function SignupPerson({ params }: { params: Promise<{ holdId: string }> }) {
  const { user: me } = await requireMainOwner({ page: true });
  const { holdId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(holdId)) notFound();
  const row = (await db.select({ h: classHolds, d: classDates, s: classSeries, u: users, city: cities.name }).from(classHolds)
    .innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
    .innerJoin(users, eq(users.id, classHolds.userId)).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classHolds.id, holdId)).limit(1))[0];
  if (!row) notFound();
  const { h, d, s, u } = row;
  const [w, sp, pp, invitees, others] = await Promise.all([
    waiverFor(h.id),
    db.select({ p: studentProfiles, school: schools.name, schoolCity: cities.name }).from(studentProfiles).leftJoin(schools, eq(schools.id, studentProfiles.schoolId)).leftJoin(cities, eq(cities.id, schools.cityId)).where(eq(studentProfiles.userId, u.id)).limit(1).then((r) => r[0] ?? null),
    db.query.professionalProfiles.findFirst({ where: eq(professionalProfiles.userId, u.id) }),
    inviteesOf(h.id),
    db.select({ id: classHolds.id, status: classHolds.status, startsAt: classDates.startsAt, title: classSeries.title, studentTitle: classSeries.studentTitle, side: classHolds.side })
      .from(classHolds).innerJoin(classDates, eq(classDates.id, classHolds.dateId)).innerJoin(classSeries, eq(classSeries.id, classHolds.seriesId))
      .where(and(eq(classHolds.userId, u.id), ne(classHolds.id, h.id))).orderBy(asc(classDates.startsAt)),
  ]);
  const inviter = h.invitedByHoldId ? (await db.select({ id: classHolds.id, first: users.firstName, last: users.lastName }).from(classHolds).innerJoin(users, eq(users.id, classHolds.userId)).where(eq(classHolds.id, h.invitedByHoldId)).limit(1))[0] : null;
  await logActivity({ actorUserId: me.id, action: "free_class.person_viewed", targetType: "class_hold", targetId: h.id });

  const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || "No name";
  const kind = h.side === "pro" ? "Professional" : u.accountType === "customer" ? "Non-student model (18+)" : "Student model";
  const years = age(u.dateOfBirth);
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="row between small" style={{ gap: 12, borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6 }}><span className="muted">{k}</span><span style={{ textAlign: "right", overflowWrap: "anywhere" }}>{v}</span></div>;
  const yn = (v: boolean | null) => (v === null ? "—" : v ? "Yes" : "No");

  return (
    <>
      <AdminHead eyebrow={`${kind} · ${titleFor(s, h.side)}`} title={name} />
      <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
        <Link className="link small" href={`/admin/free-classes/${s.id}?date=${d.id}#roster`}>← Back to the roster</Link>
        <Link className="link small" href="/admin/free-classes#signups">All sign-ups</Link>
      </div>

      <div className="card" style={{ gap: 6 }}>
        <span className="eyebrow">Their profile</span>
        <Row k="Name" v={name} />
        <Row k="Account" v={kind} />
        <Row k="Email" v={u.email ? <a className="link" href={`mailto:${u.email}`}>{u.email}</a> : "—"} />
        <Row k="Phone" v={u.phone || "—"} />
        <Row k="Age" v={years === null ? "—" : `${years}${years < 18 ? " (under 18)" : ""}`} />
        <Row k="On Nearest since" v={dayLabel(u.createdAt)} />
        {h.side !== "pro" && sp && (
          <>
            <Row k="School" v={sp.school ? `${sp.school}${sp.schoolCity ? `, ${sp.schoolCity}` : ""}` : "—"} />
            <Row k="Graduation year" v={sp.p.graduationYear ?? "—"} />
            <Row k="Student verification" v={VERIFY[sp.p.verificationStatus] ?? sp.p.verificationStatus} />
            {years !== null && years < 18 && <Row k="Parent/guardian approval" v={`${sp.p.guardianStatus === "approved" ? "Approved" : sp.p.guardianStatus === "declined" ? "Declined" : "Waiting"}${sp.p.guardianEmail ? ` · ${sp.p.guardianEmail}` : ""}`} />}
          </>
        )}
        {h.side === "pro" && pp && (
          <>
            <Row k="Business" v={pp.businessName || "—"} />
            <Row k="Profile review" v={pp.reviewStatus} />
            <Row k="ID check" v={pp.identityStatus} />
          </>
        )}
        <div className="row" style={{ gap: 12, flexWrap: "wrap", paddingTop: 4 }}>
          {h.side === "pro" && <Link className="link small" href={`/admin/professionals/${u.id}`}>Open their full professional profile →</Link>}
          {h.side !== "pro" && sp && sp.p.verificationStatus !== "verified" && <Link className="link small" href="/admin/verification">Open the Verification Queue →</Link>}
        </div>
      </div>

      <div className="card" style={{ gap: 6 }}>
        <span className="eyebrow">Their seat</span>
        <Row k="Class" v={titleFor(s, h.side)} />
        <Row k="Date" v={`${dayLabel(d.startsAt)} · check-in ${fmtTime(checkinOf(d))} · class ${fmtTime(d.startsAt)}${row.city ? ` · ${row.city}` : ""}`} />
        <Row k="Status" v={h.checkedInAt ? `Checked in ${fmtTime(h.checkedInAt)}` : STATUS[h.status] ?? h.status} />
        <Row k="Registered" v={`${dayLabel(h.createdAt)} at ${fmtTime(h.createdAt)}`} />
        {h.signedAt && <Row k="Signed up" v={`${dayLabel(h.signedAt)} at ${fmtTime(h.signedAt)}`} />}
        {h.confirmedVia && <Row k="Seat confirmed because" v={VIA[h.confirmedVia] ?? h.confirmedVia} />}
        {inviter && <Row k="Invited by" v={<Link className="link" href={`/admin/free-classes/person/${inviter.id}`}>{`${inviter.first ?? ""} ${inviter.last ?? ""}`.trim() || "A non-student model"}</Link>} />}
        {invitees.length > 0 && <Row k="People they brought" v={invitees.map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link className="link" href={`/admin/free-classes/person/${x.id}`}>{x.first ?? "Someone"}</Link> ({x.side === "pro" ? "hairstylist" : "student"}, {x.status === "signed" ? "signed up" : "finishing"})</span>)} />}
        {h.bagStatus === "paid" && <Row k="Class bag" v={`Paid ${money(h.bagCents ?? 0)}`} />}
      </div>

      {h.side !== "pro" && (
        <div className="card" style={{ gap: 6 }}>
          <span className="eyebrow">Waiver</span>
          {!s.waiverOn && <span className="small muted">This class doesn&apos;t use the waiver.</span>}
          {s.waiverOn && !w?.signedAt && (
            <>
              <span className="small" style={{ color: "#e0b25a" }}>{h.status === "waiver" ? `Waiting for the parent/guardian${w?.sentTo ? ` · sent to ${w.sentTo}` : ""}` : h.status === "standby" ? "Not signed yet — they sign it once their seat is confirmed." : "Not signed yet — they sign it when they tap Sign up."}</span>
              {h.status === "waiver" && <form action={resendWaiverAdmin}><input type="hidden" name="holdId" value={h.id} /><button className="link small">Resend the waiver to the parent/guardian</button></form>}
            </>
          )}
          {s.waiverOn && w?.signedAt && (
            <>
              <Row k="Signed" v={`${dayLabel(w.signedAt)} at ${fmtTime(w.signedAt)}`} />
              <Row k="Signed by" v={w.signer === "guardian" ? `${w.signerName ?? "—"} (${w.relationship ?? "parent/guardian"})` : `${w.signerName ?? "—"} (the model)`} />
              <Row k={WAIVER_SECTIONS.service.title} v={w.serviceConsent ? "Agreed" : "—"} />
              <Row k="Allergies or sensitivities" v={w.hasAllergies === null ? "—" : w.hasAllergies ? w.allergies || "Yes" : "None"} />
              <Row k="Photos / video / promotional use" v={`${yn(w.photoOk)} · ${yn(w.videoOk)} · ${yn(w.promoOk)}`} />
              <Link className="link small" href={`/admin/free-classes/waiver/${h.id}`}>View the full waiver →</Link>
            </>
          )}
        </div>
      )}

      {others.length > 0 && (
        <div className="card" style={{ gap: 6 }}>
          <span className="eyebrow">Their other free class seats</span>
          {others.map((o) => <Link key={o.id} href={`/admin/free-classes/person/${o.id}`} className="row between small" style={{ color: "inherit", textDecoration: "none", borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6 }}><span>{o.side === "pro" ? o.title : o.studentTitle || o.title} · {dayLabel(o.startsAt)}</span><span className="muted">{STATUS[o.status] ?? o.status}</span></Link>)}
        </div>
      )}
    </>
  );
}
