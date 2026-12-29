import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, cities, studentProfiles } from "@/db";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { RegisterForm } from "@/components/class-series/RegisterForm";
import { ClassSignUp, Countdown } from "@/components/class-series/ClassSignUp";
import { WaiverFields } from "@/components/class-series/WaiverFields";
import { ClassAvailability } from "@/components/class-series/ClassAvailability";
import { StandbyInvites } from "@/components/class-series/StandbyInvites";
import { SITE_URL, abs } from "@/lib/public/site";
import { giveUpSpot, payForBag, resendGuardianWaiver } from "@/app/class-series-actions";
import { getViewer } from "@/lib/viewer";
import {
  upcomingDates, myHold, promoteHolds, readyFor, whatsLeft, citySpots, proCityId, hairCategoryId, bagAvailable, confirmBag, waiverFor,
  dayLabel, longDay, checkinOf, calendarLink, classPath, NO_PURCHASE, STUDENT_NO_PURCHASE, DEFAULT_AFTER, titleFor, includedFor, bringFor, expectFor, modelProblem, eligibilityOf, standbyFor, inviteesOf, DEFAULT_MODEL_GETS, STANDBY_TEXT, type Series, type Side,
} from "@/lib/class-series";
import { fmtTime, money } from "@/lib/time";

export type ClassQuery = { err?: string; held?: string; done?: string; waitlist?: string; gaveup?: string; bag?: string; session_id?: string; resent?: string };

/**
 * One free class's own page (usenearest.com/class/<slug>). Anyone can look. Registering uses the normal Nearest account,
 * verification and approval; the seat is held meanwhile, then 24 hours to sign up after the email. Models sign the
 * waiver (or a parent/guardian does, under 18) before they're officially signed up. `preview` = what a student or a pro
 * sees, for the owner, without registering anyone.
 */
export async function ClassPage({ series, q, preview, door }: { series: Series; q: ClassQuery; preview?: Side; door: Side }) {
  const viewer = preview ? null : await getViewer();
  const user = viewer?.user ?? null;
  const owner = viewer?.admin?.role === "OWNER";
  if (!preview && q.bag === "done" && q.session_id && /^cs_[A-Za-z0-9_]+$/.test(q.session_id)) await (confirmBag(q.session_id).catch(() => false));

  // Each side has its own link (pros /class/<slug>, students /model-call/<studentSlug>); someone on the other side's link is sent to theirs.
  const mine: Side | null = preview ? null : user?.accountType === "student" || user?.accountType === "customer" ? "student" : user?.accountType === "professional" ? "pro" : null;
  if (mine && mine !== door) {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
    redirect(`${classPath(series, mine)}${qs ? `?${qs}` : ""}`);
  }
  const side: Side = preview ?? door;
  if (user && mine) await promoteHolds(user.id);
  const [dates, hold] = await Promise.all([upcomingDates(series.id), user ? myHold(user.id, series.id) : null]);
  const next = dates[0] ?? null;
  const open = series.status === "published" || Boolean(preview);
  const ready = user && mine ? await readyFor(user.id, side) : false;
  const bag = (await bagAvailable(series)) ? { items: series.bagItems, price: money(series.bagPriceCents ?? 0) } : null;
  let knownCity: { id: number; name: string; left: number; cap: number; mine: boolean } | null = null;
  if (user && mine === "pro") {
    const cityId = await proCityId(user.id);
    const cat = series.categoryId ?? series.categoryIds[0] ?? (await hairCategoryId());
    if (cityId && cat) { const s = await citySpots(cityId, cat, user.id); knownCity = { id: cityId, name: s.city, left: s.left, cap: s.cap, mine: s.mine }; }
  }
  const active = hold && ["held", "ready", "waiver", "signed", "standby"].includes(hold.h.status) && hold.d.status === "open" ? hold : null;
  // Non-student models (2026-12-27): standby on students-first classes, confirmed by someone they invited.
  const standby = Boolean(user && mine === "student" && standbyFor(series, user.accountType));
  const brought = active && (active.h.inviteCode || active.h.confirmedVia) ? await inviteesOf(active.h.id) : [];
  const broughtStudent = brought.find((b) => b.side === "student");
  const broughtPro = brought.find((b) => b.side === "pro");
  const holdCity = active?.d.cityId ? (await db.query.cities.findFirst({ where: eq(cities.id, active.d.cityId) }))?.name : null;
  const dateList = dates.map((d) => ({ id: d.id, label: dayLabel(d.startsAt).replace(/^\w+, /, ""), proLeft: d.proLeft, studentLeft: d.studentLeft, proSeats: d.proSeats, studentSeats: d.studentSeats }));
  const waiver = active && active.h.side === "student" ? await waiverFor(active.h.id) : null;
  let minor = false, guardianEmail: string | null = null;
  // Nearest Classroom (2026-12-28): a signed model enrollment stands in for this class's waiver.
  const room = user && mine === "student" && series.waiverOn ? await (await import("@/lib/classroom")).classroomWaiver(user.id) : null;
  // Early access: before public registration, only enrolled members on this side can register.
  const { phaseOf, fmtWhen } = await import("@/lib/classroom");
  const phase = phaseOf(series);
  const member = user && mine ? (await (await import("@/lib/classroom")).enrollmentFor(user.id, mine === "pro" ? "pro" : "model"))?.status === "active" : false;
  if (user && mine === "student" && series.waiverOn && !room) {
    const { needsGuardian } = await import("@/lib/guardian");
    minor = needsGuardian(user);
    if (minor) guardianEmail = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, user.id) }))?.guardianEmail ?? null;
  }
  const audience = preview ?? side;
  const sched = next ?? null;
  const stu = audience === "student";
  const nm = titleFor(series, audience);
  const included = includedFor(series, audience);
  const bring = bringFor(series, audience);
  const word = stu ? "model call" : "class";

  return (
    <div className="scr">
      {!preview && <TopBar back="/" />}
      <div className="body" style={{ gap: 14 }}>
        {series.photos.length > 0 && (
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <ModelCallGallery photos={series.photos} video={series.videoUrl} alt={`${nm} — the finished look`} radius={0} ratio="4 / 3" />
          </div>
        )}
        <span className="eyebrow" style={{ color: "#D9BD79" }}>{stu ? "Nearest Model Call · Complimentary" : "Learn at Nearest · Hands-on · Free"}</span>
        <h1 className="disp h1" style={{ margin: 0 }}>{nm}</h1>
        {series.educatorName && <span className="small">Taught by <b>{series.educatorName}</b>{series.educatorTitle ? `, ${series.educatorTitle}` : ""}</span>}
        {series.description && <p className="small muted p" style={{ margin: 0 }}>{series.description}</p>}

        {sched && (
          <div className="card" style={{ gap: 8 }}>
            <span className="eyebrow">Schedule{dates.length > 1 ? " · every class date" : ""}</span>
            <span className="row small"><Icon name="camera" size="s" /> <span><b>{fmtTime(checkinOf(sched))}</b> — Check-in and before photos</span></span>
            <span className="row small"><Icon name="clock" size="s" /> <span><b>{fmtTime(sched.startsAt)}</b> — Class begins (ends {fmtTime(sched.endsAt)})</span></span>
            <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="sparkle" size="s" /> <span><b>After class</b> — {series.afterClass || DEFAULT_AFTER}</span></span>
            <span className="row small"><Icon name="pin" size="s" /> <span>{sched.city ? `${sched.city} · ` : ""}address sent once you&apos;re signed up</span></span>
          </div>
        )}

        {series.sponsored && included.length > 0 && (
          <div className="card" style={{ gap: 6 }}>
            <span className="eyebrow">What&apos;s included</span>
            {included.map((i) => <span key={i} className="row small"><Icon name="check" size="s" /> {i}</span>)}
            <span className="xs muted">{stu ? STUDENT_NO_PURCHASE : NO_PURCHASE}</span>
          </div>
        )}
        {series.learn && audience !== "student" && (
          <div className="card" style={{ gap: 4 }}><span className="eyebrow">What you&apos;ll learn</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-line" }}>{series.learn}</p></div>
        )}
        {audience !== "pro" && (
          <div className="card" style={{ gap: 4 }}><span className="eyebrow">About this model call</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-line" }}>{series.modelGets || DEFAULT_MODEL_GETS}</p></div>
        )}
        {!stu && <div className="card" style={{ gap: 4 }}><span className="eyebrow">What to expect from your student model</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-line" }}>{expectFor(series)}</p></div>}
        {stu && series.beforeNote && <div className="card" style={{ gap: 4 }}><span className="eyebrow">Before you come</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-line" }}>{series.beforeNote}</p></div>}
        {bring && <div className="card" style={{ gap: 4 }}><span className="eyebrow">What to bring</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-line" }}>{bring}</p></div>}
        {series.waiverOn && audience !== "pro" && <span className="xs muted">Every model signs a short waiver before class — a parent or legal guardian signs for models under 18.</span>}

        {dates.length > 0 && open && (
          <ClassAvailability door={side} dates={dates.map((d) => ({ id: d.id, label: longDay(d.startsAt), proLeft: d.proLeft, proSeats: d.proSeats, studentLeft: d.studentLeft, studentSeats: d.studentSeats }))}
            proLink={`${SITE_URL}${classPath(series, "pro")}`} studentLink={`${SITE_URL}${classPath(series, "student")}`} preview={Boolean(preview)} />
        )}

        {q.err && <div className="card bad small"><span>{q.err}</span></div>}
        {q.waitlist && <div className="card ok small"><span className="b">You&apos;re on the waitlist.</span><span>We&apos;ll email you if a spot opens in your city.</span></div>}
        {q.gaveup && <div className="card small"><span className="b">You gave up your spot.</span><span className="muted">Thanks — someone else can come. You can register again if a spot is open.</span></div>}
        {q.bag === "cancelled" && <div className="card warn small"><span>The bag wasn&apos;t bought. Your class spot is still yours.</span></div>}
        {q.resent && <div className="card small"><span>{q.resent === "wait" ? "We just sent it — try again in a few minutes." : "Sent again to your parent or guardian."}</span></div>}

        {!open && !owner && <div className="card warn"><span className="b">Registration opens soon.</span><span className="small muted">Check back here — the class link stays the same.</span></div>}
        {!open && owner && <div className="card warn small"><span className="b">Not live yet.</span><Link className="link" href={`/admin/free-classes/${series.id}`}>Open it in admin →</Link></div>}
        {open && user && !mine && !owner && <div className="card warn small"><span>This is for Nearest {door === "student" ? "students" : "professionals"}.</span></div>}
        {open && owner && !mine && !preview && <div className="card small"><span>You&apos;re signed in as an owner. <Link className="link" href={`/admin/free-classes/${series.id}`}>Manage this class</Link> or open its preview there.</span></div>}

        {open && active?.h.status === "standby" && (
          <div className="col" style={{ gap: 12 }}>
            <span className="eyebrow">{nm} · {dayLabel(active.d.startsAt)}</span>
            <div className="card warn" style={{ gap: 8 }}>
              <span className="b" style={{ fontSize: 15 }}>You&apos;re on standby</span>
              <span className="small muted">{STANDBY_TEXT}</span>
              <span className="row between small"><span className="row" style={{ gap: 6 }}><Icon name="user" size="s" /> Student registered</span><span className="b">{broughtStudent ? `${broughtStudent.first ?? "Your student"} · ${broughtStudent.status === "signed" ? "Registered" : "Finishing sign-up"}` : "Waiting"}</span></span>
              <span className="row between small"><span className="row" style={{ gap: 6 }}><Icon name="sparkle" size="s" /> Hairstylist registered</span><span className="b">{broughtPro ? `${broughtPro.first ?? "Your hairstylist"} · ${broughtPro.status === "signed" ? "Registered" : "Finishing sign-up"}` : "Waiting"}</span></span>
            </div>
            {active.h.inviteCode && <StandbyInvites studentLink={abs(`/ci/${active.h.inviteCode}?to=student`)} proLink={abs(`/ci/${active.h.inviteCode}?to=pro`)} />}
            <span className="xs muted">Your invite links let us know the student or hairstylist came from you. They need to register for the same date.</span>
            <GiveUp holdId={active.h.id} />
          </div>
        )}
        {open && active?.h.status === "held" && mine && user && <Held holdId={active.h.id} userId={user.id} side={side} day={dayLabel(active.d.startsAt)} email={user.email ?? ""} title={nm} />}
        {open && active?.h.status === "ready" && (
          <div className="col" style={{ gap: 12 }}>
            <span className="eyebrow">{nm} · {dayLabel(active.d.startsAt)}</span>
            <div className="card ok" style={{ gap: 6 }}>
              <span className="b" style={{ fontSize: 15 }}>{active.h.confirmedVia === "open" ? `A model spot opened — you can now sign up for the ${word}` : active.h.confirmedVia ? `Your seat is confirmed — sign up for the ${word}` : `You're ${active.h.side === "pro" ? "approved" : "verified"} — you can now sign up for the ${word}`}</span>
              {broughtStudent && <span className="small">Your student: <b>{broughtStudent.first ?? "registered"}</b> · Registered</span>}
              {!broughtStudent && broughtPro && <span className="small">Your hairstylist: <b>{broughtPro.first ?? "registered"}</b> · Registered</span>}
              <span className="small muted">Your spot is held for</span>
              <Countdown until={(active.h.deadlineAt ?? new Date()).toISOString()} />
              <span className="xs muted">If you don&apos;t sign up in time, your spot is released. You can register again if spots are open.</span>
            </div>
            {active.h.side === "student" && series.waiverOn && room && <div className="card ok small" style={{ gap: 4 }}><span className="b">Your Nearest Classroom agreement is on file</span><span className="muted">You signed it when you enrolled as a Nearest Model{room.guardianSignedAt ? " (with your parent or guardian)" : ""} — nothing more to sign.</span></div>}
            <ClassSignUp holdId={active.h.id} bag={active.h.side === "pro" ? bag : null}
              waiver={active.h.side === "student" && series.waiverOn && !room && !minor ? <WaiverFields signer="self" /> : undefined}
              guardianEmail={active.h.side === "student" && series.waiverOn && minor ? guardianEmail ?? "your parent or guardian" : null} />
          </div>
        )}
        {open && active?.h.status === "waiver" && (
          <div className="col" style={{ gap: 12 }}>
            <span className="eyebrow">{nm} · {dayLabel(active.d.startsAt)}</span>
            <div className="card warn" style={{ gap: 6 }}>
              <span className="b" style={{ fontSize: 15 }}>Pending Guardian Consent</span>
              <span className="small muted">We emailed <b>{waiver?.sentTo ?? "your parent or guardian"}</b> the class waiver. You&apos;re officially signed up as soon as they sign it — you can&apos;t check in at class without it.</span>
            </div>
            <form action={resendGuardianWaiver}><input type="hidden" name="holdId" value={active.h.id} /><button className="btn ghost">Send it to them again</button></form>
            <GiveUp holdId={active.h.id} />
          </div>
        )}
        {open && active?.h.status === "signed" && (
          <div className="col" style={{ gap: 12 }}>
            <div className="col" style={{ gap: 8, alignItems: "center", textAlign: "center" }}>
              <span style={{ width: 60, height: 60, borderRadius: 30, border: "1.6px solid #2E7D55", display: "flex", alignItems: "center", justifyContent: "center", color: "#3FB27A" }}><Icon name="check" /></span>
              <h2 className="disp h2" style={{ margin: 0 }}>You have officially been signed up for the {word}</h2>
              <span className="small muted">{nm} · {longDay(active.d.startsAt)}</span>
            </div>
            <div className="card" style={{ gap: 8 }}>
              <span className="row small"><Icon name="camera" size="s" /> <span><b>{fmtTime(checkinOf(active.d))}</b> — Check-in and before photos</span></span>
              <span className="row small"><Icon name="clock" size="s" /> <span><b>{fmtTime(active.d.startsAt)}</b> — Class begins</span></span>
              <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="pin" size="s" /> <span><b>Class address</b><br /><span className="muted">{active.d.place || holdCity || "We'll email the address before class"}</span></span></span>
              {broughtStudent && <span className="row small"><Icon name="check" size="s" /> Your student: {broughtStudent.first ?? "registered"} · Registered</span>}
              {!broughtStudent && broughtPro && <span className="row small"><Icon name="check" size="s" /> Your hairstylist: {broughtPro.first ?? "registered"} · Registered</span>}
              {active.h.side === "student" && series.waiverOn && <span className="row small"><Icon name="file" size="s" /> Waiver signed{waiver?.signedAt ? ` · ${dayLabel(waiver.signedAt)}` : ""}</span>}
              {active.h.side === "pro" && active.h.bagStatus === "paid" && <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="bag" size="s" /> <span><b>Class bag — paid</b><br /><span className="muted">Pick it up at check-in. Your receipt is in your email.</span></span></span>}
            </div>
            {active.h.side === "pro" && active.h.bagStatus !== "paid" && bag && (
              <form action={payForBag} className="card warn" style={{ gap: 6 }}>
                <input type="hidden" name="holdId" value={active.h.id} />
                <span className="b">Want the class bag? · {bag.price}</span>
                <span className="xs muted">Optional — keep the tools to recreate the look. Pick it up at check-in.</span>
                <button className="btn sm">Add the bag</button>
              </form>
            )}
            <a className="btn ghost" href={calendarLink(nm, active.d, active.d.place || holdCity || "")} target="_blank" rel="noreferrer">Add to my calendar</a>
            <GiveUp holdId={active.h.id} />
          </div>
        )}

        {open && !active && hold && hold.h.status === "released" && hold.h.releaseReason === "24 hours passed" && (
          <div className="card bad" style={{ gap: 6 }}><span className="b">Your spot was released</span><span className="small muted">You didn&apos;t sign up within 24 hours of being verified, so your spot went back to the class.</span></div>
        )}
        {open && !active && hold && hold.h.status === "cancelled" && (
          <div className="card bad" style={{ gap: 6 }}><span className="b">{dayLabel(hold.d.startsAt)} was cancelled</span><span className="small muted">We&apos;re sorry. Pick another date — your account stays ready.</span></div>
        )}

        {open && !active && phase !== "open" && (
          <div className="card warn small" style={{ gap: 4 }}>
            <span className="b">{phase === "soon" ? "Registration opens soon" : member ? "You have early access" : "Early access for Nearest Classroom members"}</span>
            <span className="muted">{phase === "soon"
              ? `Nearest Classroom members can register from ${fmtWhen(series.earlyAccessAt!)}${series.publicAt ? `, everyone from ${fmtWhen(series.publicAt)}` : ""}.`
              : member ? `You can register now. It opens to everyone ${fmtWhen(series.publicAt!)}.` : `Right now only enrolled members can register. It opens to everyone ${fmtWhen(series.publicAt!)}.`}</span>
            {!member && !preview && <Link className="link small" href={stu ? "/classroom/model" : "/classroom/pro"}>{stu ? "Become a Nearest Model — free" : "Register for free training"}</Link>}
          </div>
        )}
        {open && !active && user && mine === "student" && modelProblem(series, user.accountType) && (
          <div className="card warn small"><span>{modelProblem(series, user.accountType)}</span></div>
        )}
        {open && !active && (!user || mine) && !(user && mine === "student" && modelProblem(series, user.accountType)) && (
          dates.length === 0
            ? <div className="card"><span className="b">No dates are open right now.</span><span className="small muted">Check back soon.</span></div>
            : <div className="card" style={{ gap: 12 }}>
                {user && ready && <div className="card ok small" style={{ gap: 2 }}><span className="b">You&apos;re already {side === "pro" ? "approved" : "verified"}</span><span className="muted">No waiting — you can sign up right now.</span></div>}
                <RegisterForm seriesId={series.id} dates={dateList} signedIn={Boolean(user)} fixedSide={side} ready={Boolean(ready)} knownCity={knownCity} bag={bag} again={Boolean(hold)} preview={Boolean(preview)} eligibility={eligibilityOf(series)} standby={standby} />
              </div>
        )}
        {!preview && <span className="xs muted" style={{ textAlign: "center" }}>{stu ? "Model call link" : "Class link"}: usenearest.com{classPath(series, side)}</span>}
      </div>
    </div>
  );
}

async function Held({ holdId, userId, side, day, email, title }: { holdId: string; userId: string; side: Side; day: string; email: string; title: string }) {
  const w = await whatsLeft(userId, side);
  return (
    <div className="col" style={{ gap: 12 }}>
      <span className="eyebrow">{title} · {day}</span>
      <div className="card warn" style={{ gap: 6 }}>
        <span className="b" style={{ fontSize: 15 }}>Your spot is being held</span>
        <span className="small muted">We&apos;ll email <b>{email}</b> as soon as you&apos;re {side === "pro" ? "approved and your ID is verified" : "verified"}. Then you&apos;ll have 24 hours to sign up for the class.</span>
      </div>
      <div className="col" style={{ gap: 10 }}>
        <Step done n={1} title="Account created" sub={email} />
        {"steps" in w && w.steps
          ? w.steps.map((s, i) => <Step key={s.label} done={s.done} n={i + 2} title={s.label} sub={s.done ? "Done" : s.detail ?? ""} />)
          : <Step n={2} title={w.label} sub={w.detail ?? ""} current />}
        <Step n={"steps" in w && w.steps ? w.steps.length + 2 : 3} title={side === "student" ? "Sign up + waiver" : "Sign up for the class"} sub="Opens when you're verified · 24 hours to finish" />
      </div>
      {"steps" in w && w.steps
        ? (w.steps.some((s) => !s.done) && <Link className="btn ghost" href={w.steps.find((s) => !s.done)!.href}>Finish setup</Link>)
        : (!w.waiting && <Link className="btn ghost" href={w.href}>Finish verifying</Link>)}
      {side === "student" && <div className="card" style={{ gap: 4 }}><span className="eyebrow">While you wait</span><span className="small">Got a GRANTED card from us? Tap it and cast your vote for student prices in your city.</span></div>}
      <GiveUp holdId={holdId} />
    </div>
  );
}

function Step({ n, title, sub, done, current }: { n: number; title: string; sub: string; done?: boolean; current?: boolean }) {
  return (
    <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
      <span style={{ flex: "none", width: 22, height: 22, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800,
        background: done ? "#2E7D55" : "transparent", border: `1.6px solid ${done ? "#2E7D55" : current ? "#D9BD79" : "#555"}`, color: done ? "#fff" : current ? "#D9BD79" : "#999" }}>{done ? "✓" : n}</span>
      <span className="col" style={{ gap: 1 }}><b className="small">{title}</b>{sub && <span className="xs muted">{sub}</span>}</span>
    </div>
  );
}

function GiveUp({ holdId }: { holdId: string }) {
  return (
    <details className="small" style={{ textAlign: "center" }}>
      <summary className="link" style={{ cursor: "pointer", listStyle: "none" }}>Can&apos;t make it? <u>Give up my spot</u></summary>
      <form action={giveUpSpot} className="card" style={{ gap: 8, marginTop: 8, textAlign: "left" }}>
        <input type="hidden" name="holdId" value={holdId} />
        <span className="b">Give up your spot?</span>
        <span className="small muted">Your seat goes back to the class so someone else can come. You can register again if a spot is open.</span>
        <button className="btn" name="confirm" value="yes" style={{ background: "#C0392B", color: "#fff" }}>Yes, give up my spot</button>
      </form>
    </details>
  );
}
