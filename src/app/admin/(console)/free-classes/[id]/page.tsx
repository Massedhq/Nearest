import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, classDates, cities } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { ClassSetupForm } from "@/components/class-series/ClassSetupForm";
import { requireMainOwner } from "@/lib/admin";
import { seriesById, dateCounts, roster, citiesFilling, bagsSold, hairCategoryId, dayLabel, classPath, publishProblems, checkinOf, ELIGIBILITY, eligibilityOf } from "@/lib/class-series";
import { activeCategories, setupInitial } from "@/lib/class-setup";
import { publishClass, unpublishClass, cancelClassDate, releaseHold, refundBagAction, emailSunday, checkInAction, resendWaiverAdmin, holdClassSpots, notifyClassroomMembers } from "@/app/admin/series-actions";
import { phaseOf, fmtWhen } from "@/lib/classroom";
import { SITE_URL } from "@/lib/public/site";
import { fmtTime, money } from "@/lib/time";

export const metadata = { title: "Free class" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { held: "Held — waiting on verification", ready: "Verified — 24h to sign up", waiver: "Pending waiver", signed: "Signed up", released: "Released", given_up: "Gave up", cancelled: "Date cancelled", standby: "Non-student · on standby" };
const VIA: Record<string, string> = { student: "confirmed — brought a student", pro: "confirmed — brought a hairstylist", open: "confirmed — open spot (7 days before)" };

/** Main owner: one free class — set it up, preview, Publish live, and each date's roster (waivers + check-in). */
export default async function FreeClassAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string; err?: string; live?: string; saved?: string; notified?: string }> }) {
  const { user } = await requireMainOwner({ page: true });
  const { id } = await params;
  const q = await searchParams;
  const s = await seriesById(id);
  if (!s) notFound();
  const dates = await db.select({ d: classDates, city: cities.name }).from(classDates).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classDates.seriesId, s.id)).orderBy(desc(classDates.startsAt)).limit(40);
  const counts = await dateCounts(dates.map((x) => x.d.id));
  const upcoming = dates.filter((x) => x.d.startsAt.getTime() > Date.now()).sort((a, b) => a.d.startsAt.getTime() - b.d.startsAt.getTime());
  const selId = q.date && dates.some((x) => x.d.id === q.date) ? q.date : (upcoming[0]?.d.id ?? dates[0]?.d.id ?? null);
  const sel = dates.find((x) => x.d.id === selId) ?? null;
  const people = sel ? await roster(sel.d.id) : [];
  const cat = s.categoryId ?? s.categoryIds[0] ?? (await hairCategoryId());
  const cityRows = cat ? await citiesFilling(cat) : [];
  const sold = await bagsSold(s.id);
  const problems = await publishProblems(s);
  const link = `${SITE_URL}${classPath(s, "pro")}`;
  const stuLink = `${SITE_URL}${classPath(s, "student")}`;
  const live = s.status === "published";

  return (
    <>
      <AdminHead eyebrow="Free classes" title={s.title} />
      <span className="small muted">Models: <b>{ELIGIBILITY.find((e) => e.id === eligibilityOf(s))?.label}</b></span>
      <span className="small muted">Students see it as <b>{s.studentTitle?.trim() || "— add a model call name below"}</b></span>
      {q.saved === "new" && <div className="card ok small"><span className="b">Class saved — its two links are ready.</span><span>Preview it, then tap Publish live when you&apos;re happy.</span></div>}
      {q.live && <div className="card ok small"><span className="b">It&apos;s live.</span><span>It shows under Model Calls and professionals and students can register from their own links.</span></div>}
      {q.err && <div className="card bad small"><span>{q.err}</span></div>}

      <div className="card" style={{ gap: 10 }}>
        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className={`tag ${live ? "ok" : ""}`}>{live ? "Live" : "Draft — not live yet"}</span>
          <span className="small muted">{upcoming.length} upcoming date{upcoming.length === 1 ? "" : "s"}</span>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small">Professionals&apos; link: <b>{link.replace(/^https?:\/\//, "")}</b></span>
          <CopyText text={link} label="Copy link" />
          <Link className="link small" href={classPath(s, "pro")} target="_blank">Open</Link>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small">Students&apos; link: <b>{stuLink.replace(/^https?:\/\//, "")}</b></span>
          <CopyText text={stuLink} label="Copy link" />
          <Link className="link small" href={classPath(s, "student")} target="_blank">Open</Link>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className="btn ghost sm" style={{ width: "auto" }} href={`/admin/free-classes/${s.id}/preview?as=student`}>Preview as a student</Link>
          <Link className="btn ghost sm" style={{ width: "auto" }} href={`/admin/free-classes/${s.id}/preview?as=pro`}>Preview as a professional</Link>
          {live
            ? <form action={unpublishClass}><input type="hidden" name="id" value={s.id} /><button className="btn ghost sm" style={{ width: "auto" }}>Take it offline</button></form>
            : <form action={publishClass}><input type="hidden" name="id" value={s.id} /><button className="btn sm" style={{ width: "auto" }} disabled={problems.length > 0}>Publish live</button></form>}
        </div>
        {!live && problems.length > 0 && <span className="xs muted">Before you can publish: add {problems.join(", ")}.</span>}
        {/* Nearest Classroom (2026-12-28): early access + telling enrolled members. */}
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small muted">{s.earlyAccessAt || s.publicAt
            ? `Early access ${s.earlyAccessAt ? fmtWhen(s.earlyAccessAt) : "now"} · public ${s.publicAt ? fmtWhen(s.publicAt) : "when live"} · now: ${phaseOf(s) === "open" ? "open to everyone" : phaseOf(s) === "early" ? "members only" : "not open yet"}`
            : "No early access set — opens to everyone when live."}</span>
          {live && <form action={notifyClassroomMembers}><input type="hidden" name="id" value={s.id} /><button className="btn ghost sm" style={{ width: "auto" }}>Notify enrolled members</button></form>}
        </div>
        {q.notified && <span className="xs" style={{ color: "#9FD8B8" }}>Sent to {q.notified} enrolled member{q.notified === "1" ? "" : "s"}.</span>}
      </div>

      <div className="acols">
        <ClassSetupForm key={s.updatedAt.toISOString()} userId={user.id} initial={await setupInitial(s)} categories={await activeCategories()} />

        <div className="col" style={{ gap: 16 }}>
          <div className="card" style={{ gap: 10 }} id="roster">
            <span className="eyebrow">Roster</span>
            {dates.length === 0 && <span className="small muted">Add a date to see who signs up.</span>}
            <div className="chips">
              {dates.map(({ d }) => {
                const k = counts[d.id];
                return <Link key={d.id} href={`/admin/free-classes/${s.id}?date=${d.id}#roster`} className={`chip${d.id === selId ? " on" : ""}`}>{dayLabel(d.startsAt)} · {k.pro + k.student}{d.status === "cancelled" ? " · cancelled" : ""}</Link>;
              })}
            </div>
            {sel && (
              <>
                <span className="small muted">{dayLabel(sel.d.startsAt)} · check-in {fmtTime(checkinOf(sel.d))} · class {fmtTime(sel.d.startsAt)}–{fmtTime(sel.d.endsAt)}{sel.city ? ` · ${sel.city}` : ""}{sel.d.place ? ` · ${sel.d.place}` : " · no address yet"}</span>
                {(["pro", "student"] as const).map((side) => (
                  <div key={side} className="col" style={{ gap: 6 }}>
                    <span className="b">{side === "pro" ? `Professionals (${counts[sel.d.id].pro}/${sel.d.proSeats})` : `Models (${counts[sel.d.id].student}/${sel.d.studentSeats})`}</span>
                    {(() => {
                      const k = counts[sel.d.id];
                      const seats = side === "pro" ? sel.d.proSeats : sel.d.studentSeats;
                      const held = k.held[side === "pro" ? "pro" : "student"], people = k.people[side === "pro" ? "pro" : "student"];
                      return (
                        <div className="col" style={{ gap: 6, background: "rgba(255,255,255,.04)", borderRadius: 10, padding: 10 }}>
                          <span className="small">{people} signed up · {held} held by you · <b>{Math.max(0, seats - people - held)} left</b> (what people see)</span>
                          {sel.d.status === "open" && (
                            <ActionForm action={holdClassSpots} submitLabel="Hold spots">
                              <input type="hidden" name="dateId" value={sel.d.id} />
                              <input type="hidden" name="side" value={side} />
                              <label className="field"><span>{side === "pro" ? "Professional seats to hold" : "Model spots to hold"}</span>
                                <input name="count" type="number" min={0} max={seats} defaultValue={held} inputMode="numeric" style={{ maxWidth: 120 }} /></label>
                              <span className="xs muted">They count as taken, so the class page shows fewer left. Type 0 to give them all back.</span>
                            </ActionForm>
                          )}
                        </div>
                      );
                    })()}
                    {people.filter((p) => p.h.side === side).length === 0 && <span className="small muted">Nobody yet.</span>}
                    {people.filter((p) => p.h.side === side).map((p) => {
                      const waiverOk = side === "pro" || !s.waiverOn || Boolean(p.w?.signedAt);
                      return (
                        <div key={p.h.id} className="col small" style={{ borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6, gap: 4 }}>
                          <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                            <span><Link className="link" href={`/admin/free-classes/person/${p.h.id}`}>{p.first} {p.last}</Link>{p.city ? <span className="muted"> · {p.city}</span> : null}
                              {p.h.confirmedVia && <span className="xs muted"> · Non-student, {VIA[p.h.confirmedVia] ?? "confirmed"}</span>}
                              {p.h.invitedByHoldId && (() => { const by = people.find((x) => x.h.id === p.h.invitedByHoldId); return <span className="xs muted"> · Invited by {by ? `${by.first ?? ""} ${by.last ?? ""}`.trim() : "a non-student model"}</span>; })()}</span>
                            <span className="muted">{p.h.checkedInAt ? `Checked in ${fmtTime(p.h.checkedInAt)}` : STATUS[p.h.status] ?? p.h.status}</span>
                          </div>
                          <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                            {side === "student" && s.waiverOn && (p.w?.signedAt
                              ? <Link className="link xs" href={`/admin/free-classes/waiver/${p.h.id}`}>Waiver signed {dayLabel(p.w.signedAt)}{p.w.signer === "guardian" ? ` by ${p.w.signerName} (${p.w.relationship})` : ""}</Link>
                              : <span className="xs" style={{ color: "#e0b25a" }}>{p.h.status === "waiver" ? `Waiting for parent/guardian${p.w?.sentTo ? ` · sent to ${p.w.sentTo}` : ""}` : "Waiver not signed yet"}</span>)}
                            {p.h.status === "waiver" && <form action={resendWaiverAdmin}><input type="hidden" name="holdId" value={p.h.id} /><button className="link xs">Resend waiver</button></form>}
                            {p.h.bagStatus === "paid" && <span className="xs muted">Bag paid {money(p.h.bagCents ?? 0)}</span>}
                            {p.h.status === "signed" && !p.h.checkedInAt && (waiverOk
                              ? <form action={checkInAction}><input type="hidden" name="holdId" value={p.h.id} /><button className="btn sm" style={{ width: "auto", padding: "4px 12px" }}>Check in</button></form>
                              : <span className="tag bad">Waiver needed</span>)}
                            {["held", "ready", "waiver", "signed", "standby"].includes(p.h.status) && <form action={releaseHold}><input type="hidden" name="holdId" value={p.h.id} /><button className="link xs">Release</button></form>}
                            {p.h.bagStatus === "paid" && <form action={refundBagAction}><input type="hidden" name="holdId" value={p.h.id} /><button className="link xs">Refund bag</button></form>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
                <a className="btn ghost sm" href={`/api/admin/free-classes/roster?date=${sel.d.id}`}>Download list</a>
                {sel.d.status === "open" && (
                  <>
                    <details><summary className="link small">Email everyone signed up</summary>
                      <ActionForm action={emailSunday} submitLabel="Send email">
                        <input type="hidden" name="dateId" value={sel.d.id} />
                        <label className="field"><span>Subject</span><input name="subject" maxLength={120} required /></label>
                        <label className="field"><span>Message</span><textarea name="body" rows={4} maxLength={3000} required /></label>
                      </ActionForm>
                    </details>
                    <details><summary className="link small" style={{ color: "#e07a6a" }}>Cancel this date</summary>
                      <ActionForm action={cancelClassDate} submitLabel="Cancel this date">
                        <input type="hidden" name="dateId" value={sel.d.id} />
                        <label className="field"><span>Reason (included in the email)</span><input name="reason" maxLength={300} /></label>
                        <label className="check"><input type="checkbox" name="confirm" /> <span>Cancel it and email everyone on this date. Pros who paid for a bag keep it (or refund it above).</span></label>
                      </ActionForm>
                    </details>
                  </>
                )}
              </>
            )}
          </div>

          <div className="card" style={{ gap: 8 }}>
            <span className="eyebrow">Class bag</span>
            <span className="small">Bags sold: <b>{sold}</b>{s.bagCount != null ? ` of ${s.bagCount}` : ""}{s.bagOn ? "" : " · not showing"}</span>
          </div>

          <div className="card" style={{ gap: 8 }}>
            <span className="eyebrow">First In spots by city</span>
            <span className="xs muted">Joined professionals plus held class seats, in this class&apos;s city-limit category. A second round for a city (up to 10) works the same as today.</span>
            {cityRows.length === 0 && <span className="small muted">No cities have anyone yet.</span>}
            {cityRows.map((c) => (
              <div key={c.cityId} className="row between small" style={{ borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6 }}>
                <span>{c.city}</span>
                <span style={{ color: c.left <= 0 ? "#e07a6a" : undefined }}>{c.left <= 0 ? "Full · " : ""}{c.taken + c.holds} of {c.cap}{c.holds ? ` (${c.holds} class hold${c.holds === 1 ? "" : "s"})` : ""}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
