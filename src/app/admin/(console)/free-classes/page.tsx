import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { CopyText } from "@/components/CopyText";
import { requireMainOwner } from "@/lib/admin";
import { allSeries, upcomingDates, classPath, dayLabel, recentSignups } from "@/lib/class-series";
import { SITE_URL } from "@/lib/public/site";
import { desc } from "drizzle-orm";
import { db, modelWaitlist } from "@/db";
import { ActionForm } from "@/components/ActionForm";
import { inviteModelWaitlist, setWaitlistStatus } from "@/app/admin/model-waitlist-actions";
import { ELIGIBILITY, eligibilityOf } from "@/lib/class-series";

export const metadata = { title: "Free classes" };
export const dynamic = "force-dynamic";

/** Main owner: every free class, each with its own link (2026-12-25). */
export default async function FreeClassesList() {
  await requireMainOwner({ page: true });
  const list = await allSeries();
  const dates = await Promise.all(list.map((s) => upcomingDates(s.id)));
  const host = SITE_URL.replace(/^https?:\/\//, "");
  const wait = await db.select().from(modelWaitlist).orderBy(desc(modelWaitlist.createdAt));
  const waiting = wait.filter((w) => w.status === "waiting");
  const live = list.filter((s) => s.status === "published");
  const signups = await recentSignups(40);
  const STATUS: Record<string, string> = { held: "Seat held (verifying)", ready: "Ready — 24 h to sign up", waiver: "Waiting on parent waiver", signed: "Signed up", standby: "On standby", released: "Released", given_up: "Gave up spot", cancelled: "Date cancelled" };
  const when = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
  return (
    <>
      <AdminHead eyebrow="Model & Professional Sign-Up" title="Free classes" />
      <div className="row" style={{ gap: 8 }}><Link className="btn" href="/admin/free-classes/new" style={{ width: "auto" }}>+ New free class</Link></div>
      <div className="card small" style={{ gap: 4 }}>
        <span>Set up a class, add as many dates as you want, preview it as students and pros see it, then tap <b>Publish live</b>. Each class gets its own link the moment you save it. People sign in or create their account the normal way, their seat is held until they&apos;re verified (or approved with their ID checked), then they have 24 hours to sign up. Models sign the waiver (a parent or guardian for under 18). Professionals also need an open First In spot in their city.</span>
      </div>
      <div className="card" id="signups" style={{ gap: 8 }}>
        <span className="b" style={{ fontSize: 16 }}>Sign-ups · {signups.length ? `latest ${signups.length}` : "none yet"}</span>
        <span className="xs muted">You get a bell and an email for every registration and every official sign-up. Tap a name to see their profile, verification, seat and waiver.</span>
        {!signups.length && <span className="small muted">No one has registered for a free class yet.</span>}
        {signups.map((r) => (
          <Link key={r.id} href={`/admin/free-classes/person/${r.id}`} className="row between small" style={{ gap: 8, flexWrap: "wrap", color: "inherit", textDecoration: "none", borderTop: "1px solid rgba(127,127,127,.2)", paddingTop: 6 }}>
            <span><b>{`${r.first ?? ""} ${r.last ?? ""}`.trim() || "Someone"}</b> · {r.side === "pro" ? "Professional" : r.accountType === "customer" ? "Non-student model" : "Student model"} · {r.title} · {dayLabel(r.startsAt)}</span>
            <span className="muted">{STATUS[r.status] ?? r.status} · {when(r.at)}</span>
          </Link>
        ))}
      </div>
      {list.map((s, i) => (
        <div key={s.id} className="card" style={{ gap: 6 }}>
          <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link href={`/admin/free-classes/${s.id}`} className="b" style={{ color: "inherit", fontSize: 16 }}>{s.title}</Link>
            <span className={`tag ${s.status === "published" ? "ok" : ""}`}>{s.status === "published" ? "Live" : "Draft"}</span>
          </div>
          <span className="xs muted">Students see: {s.studentTitle?.trim() || "— add a model call name"}</span>
          <span className="small muted">{dates[i].length ? `${dates[i].length} upcoming date${dates[i].length === 1 ? "" : "s"} · next ${dayLabel(dates[i][0].startsAt)}` : "No upcoming dates"}</span>
          {dates[i].length > 0 && <span className="small">Signed up so far: {dates[i].reduce((n, d) => n + d.proTaken - d.heldPro, 0)} professionals · {dates[i].reduce((n, d) => n + d.studentTaken - d.heldStudent, 0)} models{(() => { const h = dates[i].reduce((n, d) => n + d.heldPro + d.heldStudent, 0); return h ? ` · ${h} held by you` : ""; })()}{(() => { const sb = signups.filter((r) => r.seriesId === s.id && r.status === "standby").length; return sb ? ` · ${sb} on standby` : ""; })()}</span>}
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="small">Professionals: {host}{classPath(s, "pro")}</span><CopyText text={`${SITE_URL}${classPath(s, "pro")}`} label="Copy" />
          </div>
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="small">Students: {host}{classPath(s, "student")}</span><CopyText text={`${SITE_URL}${classPath(s, "student")}`} label="Copy" />
          </div>
          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            <Link className="link small" href={`/admin/free-classes/${s.id}`}>Edit &amp; roster</Link>
            <Link className="link small" href={`/admin/free-classes/${s.id}/preview?as=student`}>Preview as a student</Link>
            <Link className="link small" href={`/admin/free-classes/${s.id}/preview?as=pro`}>Preview as a professional</Link>
          </div>
        </div>
      ))}

      {/* Non-student models (2026-12-27, owner): non-students who signed up from "I am not a student". Never called a waitlist. */}
      <div className="card" id="nonstudent-models" style={{ gap: 10 }}>
        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="b" style={{ fontSize: 16 }}>Non-student models · {waiting.length} signed up</span>
          {wait.length > 0 && <a className="link small" href="/api/admin/free-classes/waitlist">Download list</a>}
        </div>
        <span className="small muted">Non-students sign up from &quot;I am not a student&quot; on the front page (18+, no account needed). They&apos;re told students get priority and that inviting a student they know and coming together gets them a guaranteed seat. Email them here and they get the model call link to pick a date. On a students-first class they go on standby and are confirmed when a student or hairstylist they invited registers for the same date — or, 7 days before class (Rules &amp; Settings → Free classes), when a model spot is still open.</span>
        {waiting.length > 0 && live.length > 0 && (
          <ActionForm action={inviteModelWaitlist} submitLabel="Email the invitation" className="col g12">
            <div className="field"><label htmlFor="wl-class">Invite them to</label>
              <select id="wl-class" name="seriesId" required>{live.map((s) => <option key={s.id} value={s.id}>{s.studentTitle?.trim() || s.title} · {ELIGIBILITY.find((e) => e.id === eligibilityOf(s))?.label}</option>)}</select>
            </div>
            <span className="xs muted">Leave everyone unticked to email all of them, or tick only the people you want.</span>
            <div className="col" style={{ gap: 6, maxHeight: 360, overflowY: "auto" }}>
              {waiting.map((w) => (
                <label key={w.id} className="row small" style={{ gap: 10, alignItems: "flex-start" }}>
                  <input type="checkbox" name="pick" value={w.id} style={{ marginTop: 3 }} />
                  <span>{w.name} · {w.city}, {w.state} · {w.email}{w.invites ? <span className="muted"> · invited {w.invites}×</span> : null}</span>
                </label>
              ))}
            </div>
          </ActionForm>
        )}
        {waiting.length > 0 && !live.length && <span className="small muted">Publish a class to email them.</span>}
        {wait.length > 0 && (
          <details>
            <summary className="link small">Manage the list</summary>
            <div className="col" style={{ gap: 6, marginTop: 8 }}>
              {wait.map((w) => (
                <form key={w.id} action={setWaitlistStatus} className="row between small" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span>{w.name} · {w.city}, {w.state} · {w.email} {w.status === "removed" && <span className="tag">Removed</span>}</span>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="status" value={w.status === "waiting" ? "removed" : "waiting"} />
                  <button className="link xs" type="submit">{w.status === "waiting" ? "Remove" : "Put back"}</button>
                </form>
              ))}
            </div>
          </details>
        )}
        {!wait.length && <span className="small muted">Nobody has signed up yet.</span>}
      </div>
    </>
  );
}
