import Image from "next/image";
import Link from "next/link";
import { ClassSeriesCard } from "@/components/class-series/ClassSeriesCard";
import { ClassroomCard } from "@/components/classroom/ClassroomCard";
import { TrendingStrip } from "@/components/TrendingStrip";
import { DemoResult } from "@/components/demo/DemoResult";
import { publicDemos } from "@/lib/demo";
import { trendingFor, stripOn } from "@/lib/trending";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";
import { callPhotos } from "@/lib/model-calls";
import { browseCalls, browsePros, browseWho } from "@/lib/browse";

export const dynamic = "force-dynamic";
export const metadata = { title: "Browse professionals", robots: { index: false, follow: false } };

/**
 * Front page → I am a student / I am not a student (2026-12-23, owner): browse the professionals (and any open Model
 * Calls) the same way Explore works, with NO prices. Booking asks them to create an account first.
 */
export default async function Browse({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { userId } = await auth();
  if (userId) redirect("/go"); // signed in → their own app (prices show there)
  const rawWho = (await searchParams).who;
  // I am a professional (2026-12-25, owner): same page and layout as the other two — look around first, no account needed to see.
  const isPro = rawWho === "pro";
  const who = browseWho(rawWho);
  const signUp = isPro ? "/pro/sign-up" : who === "student" ? "/sign-up" : "/join";
  const [pros, calls, trend] = await Promise.all([isPro ? Promise.resolve([]) : browsePros(who).catch(() => []), isPro ? Promise.resolve([]) : browseCalls(who).catch(() => []),
    isPro ? Promise.resolve([]) : stripOn().then((on) => (on ? trendingFor(who === "student" ? "student" : "public") : [])).catch(() => [])]);
  // Marketplace Demo Profiles (2026-12-29): listed after every real professional, no prices here.
  const demos = isPro ? [] : await publicDemos({ market: "DFW" }).catch(() => []);
  return (
    <div className="scr">
      <TopBar title="Browse" back="/" />
      <div className="body">
        <h1 className="disp h1">{isPro ? "Professional classes" : "Find a professional"}</h1>
        <p className="muted small p">{isPro ? "Free hands-on classes for professionals. Look around — create your free professional account when you're ready to join." : <>{who === "student" ? "Local professionals and Model Calls for students." : "Local professionals and Model Calls open to everyone."} Look around — create your free account when you&apos;re ready to book.</>}</p>
        <div className="card" style={{ gap: 8 }}>
          <Link className="btn sm" href={signUp}>{isPro ? "Create my professional account" : "Create my account to book"}</Link>
          <span className="small muted" style={{ textAlign: "center" }}>Already have an account? <Link className="link" href={isPro ? "/pro/sign-in" : "/sign-in"}>Sign in</Link></span>
        </div>

        {/* Nearest Classroom (2026-12-28, owner): each door has its own card — professionals: free training; students and non-students: Become a Nearest Model. */}
        {/* Trending now (2026-12-29, owner) — booked-most styles + the owner's social media picks. */}
        {!isPro && <TrendingStrip items={trend} bookHref={signUp} bookLabel="Create an account to book" />}
        <ClassroomCard kind={isPro ? "pro" : "model"} who={who === "student" ? "student" : "public"} />

        {calls.length > 0 && (
          <>
            {/* 2026-12-23 (owner): compact rows like a service line — small photo, name, how many open; no price, no big gallery. */}
            <h2 className="disp h2" style={{ marginTop: 6 }}>Model Calls <span className="muted" style={{ fontSize: 16 }}>· {calls.length} open</span></h2>
            <div className="card" style={{ gap: 0, padding: "4px 14px" }}>
              {calls.map((c, i) => {
                const photo = callPhotos(c.call)[0];
                const left = c.call.spots - c.call.spotsTaken;
                return (
                  <div key={c.call.id} className="row" style={{ gap: 12, alignItems: "center", padding: "12px 0", borderTop: i ? "1px solid #26262a" : "none" }}>
                    {photo
                      ? <Image src={photo} alt={`${c.call.serviceName} inspiration`} width={56} height={56} style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 10, flex: "none" }} />
                      : <span style={{ width: 56, height: 56, borderRadius: 10, background: "#1c1c1c", flex: "none" }} />}
                    <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
                      <b style={{ overflowWrap: "anywhere" }}>{c.call.serviceName}</b>
                      <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                        <span className="tag">Model Call</span>
                        <span className="tag">{left} spot{left === 1 ? "" : "s"} left</span>
                      </span>
                      <span className="small muted" style={{ overflowWrap: "anywhere" }}>{c.businessName}{c.city ? ` · ${c.city}` : ""} · {c.call.durationMin} min</span>
                    </div>
                    <Link className="btn sm" href={signUp} style={{ width: "auto", flex: "none" }}>Book</Link>
                  </div>
                );
              })}
            </div>
            <span className="xs muted">Book asks you to create your free account first.</span>
          </>
        )}

        {/* Free class (2026-12-25, owner): sits under the Model Calls — never on the front page. */}
        {/* Each section shows only its own side: students and non-students see the model call; professionals have their own section (/browse?who=pro). */}
        {/* I am not a student (2026-12-27, owner): non-students sign up to participate as a model; invite a student for a guaranteed seat. */}
        {isPro
          ? <ClassSeriesCard audience="pro" buttonLabel="See the class & register" />
          : <ClassSeriesCard audience="student" seer={who === "student" ? "student" : "nonstudent"} buttonLabel="See the model call & register" />}

        {/* Professional door (2026-12-25, owner): only the classes + sign up — no professionals list. */}
        {!isPro && <h2 className="disp h2" style={{ marginTop: 6 }}>Professionals</h2>}
        {!isPro && pros.length === 0 && demos.length === 0 && <p className="small muted p">No professionals to show here yet. Check back soon.</p>}
        {!isPro && pros.map((p) => {
          const initials = p.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
          return (
            <div key={p.userId} className="card">
              <div className="row top-a">
                {p.photoUrl ? <Image src={p.photoUrl} alt="" width={52} height={52} style={{ borderRadius: 26, objectFit: "cover" }} /> : <div className="avatar">{initials}</div>}
                <div className="col g4 grow">
                  <span className="h3 row" style={{ gap: 5 }}>{p.name}<span className="badge" role="img" aria-label="Approved by Nearest" title="Approved by Nearest"><Icon name="shield" size="s" /></span></span>
                  {p.businessName && p.businessName !== p.name && <span className="small muted">{p.businessName}</span>}
                  <span className="row small muted" style={{ gap: 8, flexWrap: "wrap" }}>
                    {p.city && <span className="row" style={{ gap: 4 }}><Icon name="pin" size="s" />{p.city}</span>}
                    {p.reviewCount > 0 && p.rating != null && <span className="row" style={{ gap: 4 }}><Icon name="star" size="s" />{p.rating} ({p.reviewCount})</span>}
                  </span>
                </div>
              </div>
              {p.photos.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                  {p.photos.map((u) => <Image key={u} src={u} alt={`Work by ${p.businessName ?? p.name}`} width={200} height={200} style={{ width: "100%", height: "auto", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />)}
                </div>
              )}
              {p.services.length > 0 && <div className="chips">{p.services.map((s) => <span key={s} className="tag">{s}</span>)}</div>}
              {!isPro && <Link className="btn ghost sm" href={signUp}>Create an account to book</Link>}
            </div>
          );
        })}
        {!isPro && demos.length > 0 && (
          <>
            <div className="col" style={{ gap: 2, marginTop: 6 }}><h3 className="disp h3" style={{ margin: 0 }}>Sample profiles</h3><span className="xs muted">The kind of professionals coming to Nearest. Request a service to tell us what you want next.</span></div>
            {demos.map((d) => <DemoResult key={d.id} d={d} showPrice={false} />)}
          </>
        )}
      </div>
    </div>
  );
}

