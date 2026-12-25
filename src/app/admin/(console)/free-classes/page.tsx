import Link from "next/link";
import Image from "next/image";
import { desc, eq } from "drizzle-orm";
import { db, classDates, cities } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { Uploader } from "@/components/Uploader";
import { VideoUploader } from "@/components/VideoUploader";
import { CopyText } from "@/components/CopyText";
import { requireMainOwner } from "@/lib/admin";
import { ensureSeries, dateCounts, roster, citiesFilling, bagsSold, hairCategoryId, dayLabel } from "@/lib/class-series";
import { saveSeriesPage, addSeriesPhotos, removeSeriesPhoto, setSeriesVideo, removeSeriesVideo, addClassDate, updateClassDate, cancelClassDate, saveBag, releaseHold, refundBagAction, emailSunday } from "@/app/admin/series-actions";
import { SITE_URL } from "@/lib/public/site";
import { fmtTime, money } from "@/lib/time";

export const metadata = { title: "Free classes" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { held: "Held — waiting on verification", ready: "Verified — 24h to sign up", signed: "Signed up", released: "Released", given_up: "Gave up", cancelled: "Sunday cancelled" };

/** Main owner: The Fluffy Ponytail — class page, Sundays, the bag, rosters and hair spots by city (2026-12-25). */
export default async function FreeClassesAdmin({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { user } = await requireMainOwner({ page: true });
  const q = await searchParams;
  const series = await ensureSeries();
  const dates = await db.select({ d: classDates, city: cities.name }).from(classDates).leftJoin(cities, eq(cities.id, classDates.cityId)).where(eq(classDates.seriesId, series.id)).orderBy(desc(classDates.startsAt)).limit(40);
  const counts = await dateCounts(dates.map((x) => x.d.id));
  const upcoming = dates.filter((x) => x.d.startsAt.getTime() > Date.now()).sort((a, b) => a.d.startsAt.getTime() - b.d.startsAt.getTime());
  const selId = q.date && dates.some((x) => x.d.id === q.date) ? q.date : (upcoming[0]?.d.id ?? dates[0]?.d.id ?? null);
  const sel = dates.find((x) => x.d.id === selId) ?? null;
  const people = sel ? await roster(sel.d.id) : [];
  const cat = series.categoryId ?? (await hairCategoryId());
  const cityRows = cat ? await citiesFilling(cat) : [];
  const sold = await bagsSold(series.id);
  const link = `${SITE_URL.replace(/^https?:\/\//, "")}/${series.slug}`;
  const items = [...series.bagItems, ...Array.from({ length: Math.max(3, 15 - series.bagItems.length) }, () => ({ name: "", qty: 1 }))].slice(0, 15);

  return (
    <>
      <AdminHead eyebrow="Professional Outreach" title="Free classes — The Fluffy Ponytail" />
      <div className="card small" style={{ gap: 6 }}>
        <span className="b">How it works</span>
        <span>Its own link, a class every Sunday, free for professionals and students. People sign in or create their account the normal way; their seat is held while they&apos;re verified (students) or approved with their ID checked (professionals). Then they get an email and have 24 hours to sign up, or the seat is released. Professionals also need an open First In spot in their city (held class seats count). Everything goes by email — no texts. It shows under Model Calls, never on the front page.</span>
      </div>

      <div className="acols">
        <div className="col" style={{ gap: 16 }}>
          <div className="card" style={{ gap: 12 }} id="page">
            <span className="eyebrow">Class page</span>
            <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className={`tag ${series.status === "published" ? "ok" : ""}`}>{series.status === "published" ? "Registration open" : "Draft — registration closed"}</span>
              <span className="small">Class link: <b>{link}</b></span>
              <CopyText text={`https://${link}`} label="Copy" />
              <Link className="link small" href={`/${series.slug}`} target="_blank">Open</Link>
            </div>
            <ActionForm action={saveSeriesPage} submitLabel="Save">
              <label className="field"><span>Title</span><input name="title" defaultValue={series.title} required maxLength={120} /></label>
              <label className="field"><span>Description</span><textarea name="description" defaultValue={series.description ?? ""} rows={3} maxLength={2000} /></label>
              <label className="check"><input type="checkbox" name="showInModelCalls" defaultChecked={series.showInModelCalls} /> <span>Show the class under Model Calls (students, browse page, pro Model Calls)</span></label>
              <label className="check"><input type="checkbox" name="published" defaultChecked={series.status === "published"} /> <span>Registration open</span></label>
            </ActionForm>
            <span className="b small">Photos of the finished look ({series.photos.length}/8) — shown whole, never cropped</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {series.photos.map((p) => (
                <form key={p} action={removeSeriesPhoto} className="col" style={{ gap: 4, alignItems: "center" }}>
                  <input type="hidden" name="url" value={p} />
                  <Image src={p} alt="" width={84} height={84} style={{ width: 84, height: 84, objectFit: "contain", background: "#111", borderRadius: 10 }} />
                  <button className="link xs">Remove</button>
                </form>
              ))}
            </div>
            {series.photos.length < 8 && <Uploader userId={user.id} folder="class-series" root="students" save={addSeriesPhotos} label="Add photos" />}
            <span className="b small">Video</span>
            {series.videoUrl ? (
              <form action={removeSeriesVideo} className="row" style={{ gap: 8, alignItems: "center" }}>
                <video src={series.videoUrl} controls preload="metadata" style={{ width: 160, borderRadius: 10, background: "#000" }} />
                <button className="link small">Remove video</button>
              </form>
            ) : null}
            <VideoUploader userId={user.id} root="students" folder="class-video" maxSeconds={180} maxMb={200} save={setSeriesVideo} label={series.videoUrl ? "Replace the video" : "Add a video"} />
          </div>

          <div className="card" style={{ gap: 12 }} id="bag">
            <span className="eyebrow">Class bag (professionals, optional)</span>
            <span className="small muted">You list what&apos;s in it and set the price. Professionals can add it when they sign up; it&apos;s paid by card and picked up at class. Bags sold: <b>{sold}</b>{series.bagCount != null ? ` of ${series.bagCount}` : ""}.</span>
            <ActionForm action={saveBag} submitLabel="Save bag">
              {items.map((it, i) => (
                <div key={i} className="row" style={{ gap: 8 }}>
                  <input name={`item_${i}`} defaultValue={it.name} placeholder={i === 0 ? "Item name" : "Add an item…"} style={{ flex: 1 }} maxLength={80} />
                  <input name={`qty_${i}`} defaultValue={it.name ? String(it.qty) : ""} placeholder="Qty" inputMode="numeric" style={{ width: 64 }} />
                </div>
              ))}
              <label className="field"><span>Bag price</span><input name="price" defaultValue={series.bagPriceCents ? (series.bagPriceCents / 100).toFixed(2) : ""} placeholder="$" inputMode="decimal" /></label>
              <label className="field"><span>How many bags you have (blank = no limit)</span><input name="count" defaultValue={series.bagCount ?? ""} inputMode="numeric" /></label>
              <label className="check"><input type="checkbox" name="bagOn" defaultChecked={series.bagOn} /> <span>Show the bag on registration</span></label>
            </ActionForm>
          </div>

          <div className="card" style={{ gap: 10 }} id="cities">
            <span className="eyebrow">Hair spots by city</span>
            <span className="small muted">Same First In counts as joining Nearest — joined professionals plus held class seats. Opening a second round for a city (up to 10) works the same as today, in Outreach → Markets.</span>
            {cityRows.length === 0 && <span className="small muted">No cities have anyone yet.</span>}
            {cityRows.map((c) => (
              <div key={c.cityId} className="row between small" style={{ borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6 }}>
                <span>{c.city}</span>
                <span className={c.left <= 0 ? "b" : ""} style={{ color: c.left <= 0 ? "#e07a6a" : undefined }}>{c.left <= 0 ? "Full · " : ""}{c.taken + c.holds} of {c.cap}{c.holds ? ` (${c.holds} class hold${c.holds === 1 ? "" : "s"})` : ""}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="col" style={{ gap: 16 }}>
          <div className="card" style={{ gap: 12 }} id="sundays">
            <span className="eyebrow">Sundays</span>
            <ActionForm action={addClassDate} submitLabel="Add Sunday">
              <label className="field"><span>Date</span><input type="date" name="day" required /></label>
              <div className="row" style={{ gap: 8 }}>
                <label className="field" style={{ flex: 1 }}><span>Start</span><input type="time" name="start" defaultValue="13:00" required /></label>
                <label className="field" style={{ flex: 1 }}><span>End</span><input type="time" name="end" defaultValue="16:00" required /></label>
              </div>
              <label className="field"><span>City</span><input name="city" placeholder="Frisco" maxLength={80} /></label>
              <label className="field"><span>Class address (private until someone is signed up)</span><input name="place" maxLength={200} /></label>
              <div className="row" style={{ gap: 8 }}>
                <label className="field" style={{ flex: 1 }}><span>Pro seats</span><input name="proSeats" inputMode="numeric" defaultValue="25" required /></label>
                <label className="field" style={{ flex: 1 }}><span>Student seats</span><input name="studentSeats" inputMode="numeric" defaultValue="25" required /></label>
              </div>
            </ActionForm>
            {dates.length === 0 && <span className="small muted">No Sundays yet.</span>}
            {dates.map(({ d, city }) => {
              const k = counts[d.id];
              return (
                <Link key={d.id} href={`/admin/free-classes?date=${d.id}#roster`} className="col g4" style={{ textDecoration: "none", color: "inherit", borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 8, opacity: d.id === selId ? 1 : 0.85 }}>
                  <div className="row between"><span className="b">{dayLabel(d.startsAt)} · {fmtTime(d.startsAt)}{city ? ` · ${city}` : ""}</span><span className={`tag ${d.status === "open" ? "ok" : d.status === "cancelled" ? "bad" : ""}`}>{d.status === "open" ? (k.pro >= d.proSeats && k.student >= d.studentSeats ? "Full" : "Open") : d.status === "cancelled" ? "Cancelled" : "Done"}</span></div>
                  <span className="small muted">Pros {k.pro}/{d.proSeats} · Students {k.student}/{d.studentSeats}</span>
                </Link>
              );
            })}
          </div>

          {sel && (
            <div className="card" style={{ gap: 12 }} id="roster">
              <span className="eyebrow">{dayLabel(sel.d.startsAt)} · Roster</span>
              {(["pro", "student"] as const).map((side) => (
                <div key={side} className="col" style={{ gap: 6 }}>
                  <span className="b">{side === "pro" ? "Professionals" : "Students"}</span>
                  {people.filter((p) => p.h.side === side).length === 0 && <span className="small muted">Nobody yet.</span>}
                  {people.filter((p) => p.h.side === side).map((p) => (
                    <div key={p.h.id} className="row between small" style={{ borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6, gap: 8, flexWrap: "wrap" }}>
                      <span>{p.first} {p.last}{p.city ? <span className="muted"> · {p.city}</span> : null}</span>
                      <span className="row" style={{ gap: 8, alignItems: "center" }}>
                        <span className="muted">{STATUS[p.h.status] ?? p.h.status}{p.h.status === "ready" && p.h.deadlineAt ? ` · until ${fmtTime(p.h.deadlineAt)} ${dayLabel(p.h.deadlineAt)}` : ""}{p.h.bagStatus === "paid" ? ` · bag paid ${money(p.h.bagCents ?? 0)}` : p.h.bagStatus === "refunded" ? " · bag refunded" : ""}</span>
                        {["held", "ready", "signed"].includes(p.h.status) && <form action={releaseHold}><input type="hidden" name="holdId" value={p.h.id} /><button className="link xs">Release</button></form>}
                        {p.h.bagStatus === "paid" && <form action={refundBagAction}><input type="hidden" name="holdId" value={p.h.id} /><button className="link xs">Refund bag</button></form>}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
              <a className="btn ghost sm" href={`/api/admin/free-classes/roster?date=${sel.d.id}`}>Download list</a>
              {sel.d.status === "open" && (
                <>
                  <details><summary className="link small">Change seats or address</summary>
                    <ActionForm action={updateClassDate} submitLabel="Save">
                      <input type="hidden" name="dateId" value={sel.d.id} />
                      <div className="row" style={{ gap: 8 }}>
                        <label className="field" style={{ flex: 1 }}><span>Pro seats</span><input name="proSeats" defaultValue={sel.d.proSeats} inputMode="numeric" /></label>
                        <label className="field" style={{ flex: 1 }}><span>Student seats</span><input name="studentSeats" defaultValue={sel.d.studentSeats} inputMode="numeric" /></label>
                      </div>
                      <label className="field"><span>Class address</span><input name="place" defaultValue={sel.d.place ?? ""} maxLength={200} /></label>
                    </ActionForm>
                  </details>
                  <details><summary className="link small">Email everyone signed up</summary>
                    <ActionForm action={emailSunday} submitLabel="Send email">
                      <input type="hidden" name="dateId" value={sel.d.id} />
                      <label className="field"><span>Subject</span><input name="subject" maxLength={120} required /></label>
                      <label className="field"><span>Message</span><textarea name="body" rows={4} maxLength={3000} required /></label>
                    </ActionForm>
                  </details>
                  <details><summary className="link small" style={{ color: "#e07a6a" }}>Cancel this Sunday</summary>
                    <ActionForm action={cancelClassDate} submitLabel="Cancel this Sunday">
                      <input type="hidden" name="dateId" value={sel.d.id} />
                      <label className="field"><span>Reason (included in the email)</span><input name="reason" maxLength={300} /></label>
                      <label className="check"><input type="checkbox" name="confirm" /> <span>Cancel it and email everyone on this Sunday. Pros who paid for a bag keep it (or you can refund it above).</span></label>
                    </ActionForm>
                  </details>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
