/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { asc } from "drizzle-orm";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { db, categories } from "@/db";
import { allSocial, trendingFor, stripOn, SOURCES, trendLabel, MIN_BOOKINGS, DAYS } from "@/lib/trending";
import { setTrendingActive, deleteTrendingStyle, setStripOn } from "@/app/admin/trending-actions";
import { TrendingStyleForm } from "@/components/TrendingStyleForm";
import { TrendingStrip } from "@/components/TrendingStrip";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { TZ } from "@/lib/time";

export const metadata = { title: "Trending styles" };
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** Main owner: the Trending now strip — what people see, add styles from social media, take them down. */
export default async function TrendingAdmin({ searchParams }: { searchParams: Promise<{ msg?: string; edit?: string }> }) {
  const { user } = await requireMainOwner({ page: true });
  const q = await searchParams;
  const [on, rows, cats, preview] = await Promise.all([stripOn(), allSocial(), db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.name)), trendingFor("student").catch(() => [])]);
  const editing = q.edit ? rows.find((r) => r.id === q.edit) : undefined;
  const sources = Object.entries(SOURCES) as [string, string][];
  const booked = preview.filter((p) => p.kind === "booked").length;

  return (
    <>
      <AdminHead eyebrow="Trending Styles" title="Trending styles" />
      {q.msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{q.msg}</span></div>}

      <div className="card" style={{ gap: 10, marginBottom: 16 }}>
        <div className="row between" style={{ gap: 10, flexWrap: "wrap" }}>
          <span className="small"><b>The Trending now strip is {on ? "showing" : "hidden"}</b><br /><span className="xs muted">Top of Explore for students, and the I am a student / I am not a student browse pages.</span></span>
          <form action={setStripOn}><input type="hidden" name="on" value={on ? "0" : "1"} /><button className={on ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }}>{on ? "Hide the strip" : "Show the strip"}</button></form>
        </div>
        <span className="xs muted">It mixes two kinds: styles booked most in the last {DAYS} days (counted automatically once a style has {MIN_BOOKINGS}+ bookings that week) and the styles you add below from social media.</span>
      </div>

      <div className="card" style={{ gap: 10, marginBottom: 16, overflow: "hidden" }}>
        <span className="eyebrow">What students see now · {booked} booked · {preview.length - booked} yours</span>
        {preview.length ? <div style={{ padding: "0 22px" }}><TrendingStrip items={preview} bookHref="#" bookLabel="Book" /></div> : <span className="small muted">Nothing to show yet — add a style below. Booked styles appear by themselves as bookings come in.</span>}
      </div>

      <div className="acols">
        <div className="card" style={{ gap: 12 }} id="add">
          <div className="row between"><span className="eyebrow">{editing ? `Edit ${editing.title}` : "Add a trending style"}</span>{editing && <Link className="link small" href="/admin/trending">Cancel</Link>}</div>
          <TrendingStyleForm key={editing?.id ?? "new"} userId={user.id} categories={cats} sources={sources}
            initial={editing ? { id: editing.id, title: editing.title, photoUrl: editing.photoUrl, source: editing.source, postUrl: editing.postUrl, categoryId: editing.categoryId, showUntil: editing.showUntil ? ymd(editing.showUntil) : "" } : {}} />
          <span className="xs muted">Someone else&apos;s Instagram or TikTok photo belongs to them. Use your own photo, a Nearest professional&apos;s own work of that style, or a photo the creator said yes to.</span>
        </div>

        <div className="card" style={{ gap: 0 }}>
          <span className="eyebrow" style={{ paddingBottom: 8 }}>Your styles · {rows.length}</span>
          {rows.length === 0 && <span className="small muted">None yet.</span>}
          {rows.map((r) => (
            <div key={r.id} className="row" style={{ gap: 12, alignItems: "center", borderTop: "1px solid #1C1C1F", padding: "10px 0" }}>
              <img src={r.photoUrl} alt="" style={{ width: 48, height: 64, borderRadius: 10, objectFit: "cover", flex: "none" }} />
              <span className="grow" style={{ minWidth: 0 }}>
                <b className="small" style={{ display: "block" }}>{r.title}</b>
                <span className="xs muted">{[trendLabel(r.source), r.category, r.showing ? (r.showUntil ? `until ${day(r.showUntil)}` : "showing") : r.active ? "ended" : "taken down"].filter(Boolean).join(" · ")}</span>
                {r.postUrl && <a className="link xs" href={r.postUrl} target="_blank" rel="noreferrer" style={{ display: "block" }}>Open the post</a>}
              </span>
              <span className="col" style={{ gap: 6, alignItems: "flex-end" }}>
                <Link className="link xs" href={`/admin/trending?edit=${r.id}#add`}>Edit</Link>
                <form action={setTrendingActive}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="on" value={r.active ? "0" : "1"} /><button className="link xs">{r.active ? "Take down" : "Put back"}</button></form>
                <form action={deleteTrendingStyle}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label="Delete" ask="Delete this style? This can't be undone." className="link xs" /></form>
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
