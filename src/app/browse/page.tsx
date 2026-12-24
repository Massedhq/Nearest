import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { TopBar } from "@/components/TopBar";
import { Icon } from "@/components/Icon";
import { ModelCallCard } from "@/components/ModelCallCard";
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
  const who = browseWho((await searchParams).who);
  const signUp = who === "student" ? "/sign-up" : "/join";
  const [pros, calls] = await Promise.all([browsePros(who).catch(() => []), browseCalls(who).catch(() => [])]);
  return (
    <div className="scr">
      <TopBar title="Browse" back="/" />
      <div className="body">
        <h1 className="disp h1">Find a professional</h1>
        <p className="muted small p">{who === "student" ? "Local professionals and Model Calls for students." : "Local professionals and Model Calls open to everyone."} Look around — create your free account when you&apos;re ready to book.</p>
        <div className="card" style={{ gap: 8 }}>
          <Link className="btn sm" href={signUp}>Create my account to book</Link>
          <span className="small muted" style={{ textAlign: "center" }}>Already have an account? <Link className="link" href="/sign-in">Sign in</Link></span>
        </div>

        {calls.length > 0 && (
          <>
            <h2 className="disp h2" style={{ marginTop: 6 }}>Model Calls</h2>
            {calls.map((c) => <ModelCallCard key={c.call.id} c={c} side={who === "student" ? "student" : "partner"} hidePrice href={signUp} bookLabel="Create an account to book" />)}
          </>
        )}

        <h2 className="disp h2" style={{ marginTop: 6 }}>Professionals</h2>
        {pros.length === 0 && <p className="small muted p">No professionals to show here yet. Check back soon.</p>}
        {pros.map((p) => {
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
              <Link className="btn ghost sm" href={signUp}>Create an account to book</Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
