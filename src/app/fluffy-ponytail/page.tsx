import Link from "next/link";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { RegisterForm } from "@/components/class-series/RegisterForm";
import { ClassSignUp, Countdown } from "@/components/class-series/ClassSignUp";
import { giveUpSpot, payForBag } from "@/app/class-series-actions";
import { getViewer } from "@/lib/viewer";
import {
  SERIES_SLUG, ensureSeries, upcomingDates, myHold, promoteHolds, readyFor, whatsLeft, citySpots, proCityId, hairCategoryId,
  bagAvailable, confirmBag, dayLabel, longDay, arriveBy, calendarLink, type Side,
} from "@/lib/class-series";
import { db, cities } from "@/db";
import { eq } from "drizzle-orm";
import { fmtTime, money } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "The Fluffy Ponytail — free hands-on class", description: "A free hands-on class from Nearest. Professionals learn the look; students are the models. Every tool, material and the hair is provided." };

type SP = Promise<{ err?: string; held?: string; done?: string; waitlist?: string; gaveup?: string; bag?: string; session_id?: string }>;

/**
 * The Fluffy Ponytail — the class's own link (2026-12-25, owner). Anyone can look. Registering uses the normal
 * Nearest account, verification and approval; the seat is held meanwhile, then 24 hours to sign up after the email.
 */
export default async function FluffyPonytail({ searchParams }: { searchParams: SP }) {
  const q = await searchParams;
  const series = await ensureSeries(SERIES_SLUG);
  const viewer = await getViewer();
  const user = viewer?.user ?? null;
  const owner = viewer?.admin?.role === "OWNER";
  if (q.bag === "done" && q.session_id && /^cs_[A-Za-z0-9_]+$/.test(q.session_id)) await confirmBag(q.session_id).catch(() => false);

  const side: Side | null = user?.accountType === "student" ? "student" : user?.accountType === "professional" ? "pro" : null;
  if (user && side) await promoteHolds(user.id);
  const [dates, hold] = await Promise.all([upcomingDates(series.id), user ? myHold(user.id, series.id) : null]);
  const next = dates[0] ?? null;
  const open = series.status === "published";
  const ready = user && side ? await readyFor(user.id, side) : false;
  const bagOk = await bagAvailable(series);
  const bag = bagOk ? { items: series.bagItems, price: money(series.bagPriceCents ?? 0) } : null;
  let knownCity: { id: number; name: string; left: number; cap: number; mine: boolean } | null = null;
  if (user && side === "pro") {
    const cityId = await proCityId(user.id);
    const cat = series.categoryId ?? (await hairCategoryId());
    if (cityId && cat) { const s = await citySpots(cityId, cat, user.id); knownCity = { id: cityId, name: s.city, left: s.left, cap: s.cap, mine: s.mine }; }
  }
  const active = hold && ["held", "ready", "signed"].includes(hold.h.status) && hold.d.status === "open" ? hold : null;
  const holdCity = active?.d.cityId ? (await db.query.cities.findFirst({ where: eq(cities.id, active.d.cityId) }))?.name : null;
  const dateList = dates.map((d) => ({ id: d.id, label: dayLabel(d.startsAt).replace(/^\w+, /, ""), proLeft: d.proLeft, studentLeft: d.studentLeft }));

  return (
    <div className="scr">
      <TopBar back="/" />
      <div className="body" style={{ gap: 14 }}>
        {series.photos.length > 0 ? (
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <ModelCallGallery photos={series.photos} video={series.videoUrl} alt={`${series.title} — the finished look`} radius={0} ratio="4 / 3" />
          </div>
        ) : null}
        <span className="eyebrow" style={{ color: "#D9BD79" }}>Learn at Nearest · Hands-on · Free</span>
        <h1 className="disp h1" style={{ margin: 0 }}>{series.title}</h1>
        {series.description && <p className="small muted p" style={{ margin: 0 }}>{series.description}</p>}
        {next && <div className="row small"><Icon name="cal" size="s" /> <span><b>Every Sunday</b> · {fmtTime(next.startsAt)}–{fmtTime(next.endsAt)}</span></div>}
        {next && <div className="row small"><Icon name="pin" size="s" /> <span>{next.city ? `${next.city} · ` : ""}address sent once you&apos;re signed up</span></div>}
        {next && (
          <div className="g2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div className="card" style={{ gap: 2, padding: 12 }}><span className="xs muted">Professionals</span><b style={{ fontSize: 19 }}>{next.proLeft} left</b><span className="xs muted">of {next.proSeats} · {dayLabel(next.startsAt)}</span></div>
            <div className="card" style={{ gap: 2, padding: 12 }}><span className="xs muted">Students</span><b style={{ fontSize: 19 }}>{next.studentLeft} left</b><span className="xs muted">of {next.studentSeats} · {dayLabel(next.startsAt)}</span></div>
          </div>
        )}

        {q.err && <div className="card bad small"><span>{q.err}</span></div>}
        {q.waitlist && <div className="card ok small"><span className="b">You&apos;re on the waitlist.</span><span>We&apos;ll email you if a hair spot opens in your city.</span></div>}
        {q.gaveup && <div className="card small"><span className="b">You gave up your spot.</span><span className="muted">Thanks — someone else can come. You can register again if a spot is open.</span></div>}
        {q.bag === "cancelled" && <div className="card warn small"><span>The bag wasn&apos;t bought. Your class spot is still yours.</span></div>}

        {!open && !owner && <div className="card warn"><span className="b">Registration opens soon.</span><span className="small muted">Check back here — the class link stays the same.</span></div>}
        {!open && owner && <div className="card warn small"><span className="b">Draft — only owners see registration closed like this.</span><Link className="link" href="/admin/free-classes">Set it up in admin →</Link></div>}

        {open && user && !side && !owner && <div className="card warn small"><span>This class is for Nearest students and professionals.</span></div>}
        {open && owner && !side && <div className="card small"><span>You&apos;re signed in as an owner. Manage the class in <Link className="link" href="/admin/free-classes">admin</Link>.</span></div>}

        {/* Signed in with a seat */}
        {open && active?.h.status === "held" && side && <Held holdId={active.h.id} userId={user!.id} side={side} day={dayLabel(active.d.startsAt)} email={user!.email ?? ""} />}
        {open && active?.h.status === "ready" && (
          <div className="col" style={{ gap: 12 }}>
            <span className="eyebrow">{series.title} · {dayLabel(active.d.startsAt)}</span>
            <div className="card ok" style={{ gap: 6 }}>
              <span className="b" style={{ fontSize: 15 }}>You&apos;re {active.h.side === "pro" ? "approved" : "verified"} — you can now sign up for the class</span>
              <span className="small muted">Your spot is held for</span>
              <Countdown until={(active.h.deadlineAt ?? new Date()).toISOString()} />
              <span className="xs muted">If you don&apos;t sign up in time, your spot is released. You can register again if spots are open.</span>
            </div>
            <div className="card" style={{ gap: 6 }}>
              <span className="row small"><Icon name="cal" size="s" /> <span><b>{longDay(active.d.startsAt)}</b> · {fmtTime(active.d.startsAt)}–{fmtTime(active.d.endsAt)}</span></span>
              <span className="row small"><Icon name="bag" size="s" /> Everything is provided: tools, materials and hair</span>
            </div>
            <ClassSignUp holdId={active.h.id} bag={active.h.side === "pro" ? bag : null} />
          </div>
        )}
        {open && active?.h.status === "signed" && (
          <div className="col" style={{ gap: 12 }}>
            <div className="col" style={{ gap: 8, alignItems: "center", textAlign: "center" }}>
              <span style={{ width: 60, height: 60, borderRadius: 30, border: "1.6px solid #2E7D55", display: "flex", alignItems: "center", justifyContent: "center", color: "#3FB27A" }}><Icon name="check" /></span>
              <h2 className="disp h2" style={{ margin: 0 }}>You have officially been signed up for the class</h2>
              <span className="small muted">{series.title} · {longDay(active.d.startsAt)}</span>
            </div>
            <div className="card" style={{ gap: 8 }}>
              <span className="row small"><Icon name="clock" size="s" /> <span><b>{fmtTime(active.d.startsAt)}</b> · please arrive by {arriveBy(active.d.startsAt)}</span></span>
              <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="pin" size="s" /> <span><b>Class address</b><br /><span className="muted">{active.d.place || holdCity || "We'll email the address before class"}</span></span></span>
              {active.h.side === "pro" && active.h.bagStatus === "paid"
                ? <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="bag" size="s" /> <span><b>Class bag — paid</b><br /><span className="muted">Pick it up at check-in. Your receipt is in your email.</span></span></span>
                : <span className="row small" style={{ alignItems: "flex-start" }}><Icon name="bag" size="s" /> <span><b>Everything is provided</b><br /><span className="muted">Tools, materials and hair.</span></span></span>}
            </div>
            {active.h.side === "pro" && active.h.bagStatus !== "paid" && bag && (
              <form action={payForBag} className="card warn" style={{ gap: 6 }}>
                <input type="hidden" name="holdId" value={active.h.id} />
                <span className="b">Want the class bag? · {bag.price}</span>
                <span className="xs muted">Optional — keep the tools to recreate the look. Pick it up at check-in.</span>
                <button className="btn sm">Add the bag</button>
              </form>
            )}
            <a className="btn ghost" href={calendarLink(series.title, active.d, active.d.place || holdCity || "")} target="_blank" rel="noreferrer">Add to my calendar</a>
            <GiveUp holdId={active.h.id} />
          </div>
        )}

        {/* Released / given up / cancelled Sunday */}
        {open && !active && hold && hold.h.status === "released" && hold.h.releaseReason === "24 hours passed" && (
          <div className="card bad" style={{ gap: 6 }}><span className="b">Your spot was released</span><span className="small muted">You didn&apos;t sign up within 24 hours of being verified, so your spot went back to the class.</span></div>
        )}
        {open && !active && hold && hold.h.status === "cancelled" && (
          <div className="card bad" style={{ gap: 6 }}><span className="b">{dayLabel(hold.d.startsAt)} was cancelled</span><span className="small muted">We&apos;re sorry. Pick another Sunday — your account stays ready.</span></div>
        )}

        {/* Register (no seat right now) */}
        {open && !active && (!user || side) && (
          dates.length === 0
            ? <div className="card"><span className="b">No Sundays are open right now.</span><span className="small muted">Check back soon.</span></div>
            : <div className="card" style={{ gap: 12 }}>
                {user && ready && <div className="card ok small" style={{ gap: 2 }}><span className="b">You&apos;re already {side === "pro" ? "approved" : "verified"}</span><span className="muted">No waiting — you can sign up right now.</span></div>}
                <RegisterForm dates={dateList} signedIn={Boolean(user)} fixedSide={side} ready={Boolean(ready)} knownCity={knownCity} bag={bag} again={Boolean(hold)} />
              </div>
        )}
      </div>
    </div>
  );
}

async function Held({ holdId, userId, side, day, email }: { holdId: string; userId: string; side: Side; day: string; email: string }) {
  const w = await whatsLeft(userId, side);
  return (
    <div className="col" style={{ gap: 12 }}>
      <span className="eyebrow">The Fluffy Ponytail · {day}</span>
      <div className="card warn" style={{ gap: 6 }}>
        <span className="b" style={{ fontSize: 15 }}>Your spot is being held</span>
        <span className="small muted">We&apos;ll email <b>{email}</b> as soon as you&apos;re {side === "pro" ? "approved and your ID is verified" : "verified"}. Then you&apos;ll have 24 hours to sign up for the class.</span>
      </div>
      <div className="col" style={{ gap: 10 }}>
        <Step done n={1} title="Account created" sub={email} />
        {"steps" in w && w.steps
          ? w.steps.map((s, i) => <Step key={s.label} done={s.done} n={i + 2} title={s.label} sub={s.done ? "Done" : s.detail ?? ""} />)
          : <Step n={2} title={w.label} sub={w.detail ?? ""} current />}
        <Step n={"steps" in w && w.steps ? w.steps.length + 2 : 3} title="Sign up for the class" sub="Opens when you're verified · 24 hours to finish" />
      </div>
      {"steps" in w && w.steps
        ? (w.steps.some((s) => !s.done) && <Link className="btn ghost" href={w.steps.find((s) => !s.done)!.href}>Finish setup</Link>)
        : (!w.waiting && <Link className="btn ghost" href={w.href}>Finish verifying</Link>)}
      {side === "student" && (
        <div className="card" style={{ gap: 4 }}><span className="eyebrow">While you wait</span><span className="small">Got a GRANTED card from us? Tap it and cast your vote for student prices in your city.</span></div>
      )}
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
