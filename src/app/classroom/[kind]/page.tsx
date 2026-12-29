import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { ClassroomEnroll } from "@/components/classroom/ClassroomEnroll";
import { startClassroom } from "@/app/classroom-actions";
import { getViewer } from "@/lib/viewer";
import {
  cardsShown, isKind, kindAllowed, enrollmentFor, prefillFor, getTerms, isMinor, PRO_CARD, MODEL_CARD, ACKS, MEDIA_TEXT, MEDIA_NOTE, RISK_TITLE,
  STYLE_CHOICES, LENGTH_CHOICES, EXPERIENCE_CHOICES, DAY_CHOICES, TRAVEL_CHOICES, SHIRT_SIZES,
} from "@/lib/classroom";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nearest Classroom", robots: { index: false } };

/**
 * Nearest Classroom enrollment (2026-12-28, owner spec): /classroom/pro (free hands-on training) and /classroom/model
 * (Become a Nearest Model). Step 1 = their Nearest account (the normal sign-up for their door — nothing new),
 * step 2 = details, step 3 = Terms + signature. ?resign=1 = sign the updated Terms.
 */
export default async function ClassroomPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ who?: string; resign?: string }> }) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  const sp = await searchParams;
  const who = sp.who === "public" ? "public" : sp.who === "student" ? "student" : null;
  const viewer = await getViewer();
  const user = viewer?.user ?? null;
  const card = kind === "pro" ? PRO_CARD : MODEL_CARD;
  const back = kind === "pro" ? "/browse?who=pro" : who === "public" ? "/browse?who=public" : "/browse?who=student";
  // Hidden by the owner: new sign-ups see "not open right now"; people already enrolled can still open theirs.
  const shown = (await cardsShown())[kind];
  const mineAlready = user ? await enrollmentFor(user.id, kind) : null;
  if (!shown && !(mineAlready && mineAlready.status !== "removed")) {
    return (
      <div className="scr">
        <TopBar back={back} />
        <div className="body" style={{ gap: 12 }}>
          <span className="eyebrow">Nearest Classroom</span>
          <h1 className="disp h2">{kind === "pro" ? "Free training sign-up isn't open right now" : "Model sign-up isn't open right now"}</h1>
          <span className="small muted">Check back soon.</span>
        </div>
      </div>
    );
  }

  // Step 1 — their Nearest account (signed out).
  if (!user) {
    return (
      <div className="scr">
        <TopBar back={back} />
        <div className="body" style={{ gap: 16 }}>
          <div className="col g4">
            <span className="eyebrow">Nearest Classroom · Step 1 of 3</span>
            <h1 className="disp h2">{card.title}</h1>
            <span className="small muted">{card.body}</span>
          </div>
          {kind === "pro" ? (
            <div className="card small" style={{ gap: 6 }}><span>{PRO_CARD.provided}</span><span>{PRO_CARD.fees}</span></div>
          ) : (
            <div className="card small" style={{ gap: 6 }}>{MODEL_CARD.points.map((p) => <span key={p}>✓ {p}</span>)}</div>
          )}
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">First, your Nearest account</span>
            <span className="small muted">{kind === "pro" ? "Create your free professional account, or sign in to the one you have. You'll come right back here to finish." : who === "public" ? "Create your free Nearest account (18+), or sign in. You'll come right back here to finish." : who === "student" ? "Create your free student account, or sign in. You'll come right back here to finish." : "Create your free account, or sign in. You'll come right back here to finish."}</span>
            {kind === "model" && !who ? (
              <>
                <Start kind={kind} who="student" go="signup" label="I'm a student — create my account" />
                <Start kind={kind} who="public" go="signup" label="I'm not a student (18+) — create my account" ghost />
              </>
            ) : (
              <Start kind={kind} who={who ?? "student"} go="signup" label={kind === "pro" ? "Create my professional account" : "Create my account"} />
            )}
            <Start kind={kind} who={who ?? "student"} go="signin" label="I already have an account — sign in" link />
          </div>
        </div>
      </div>
    );
  }

  // Signed in with the wrong kind of account for this enrollment.
  if (!kindAllowed(user.accountType, kind)) {
    const other = kind === "pro" ? "/classroom/model" : "/classroom/pro";
    return (
      <div className="scr">
        <TopBar back="/go" />
        <div className="body" style={{ gap: 14 }}>
          <span className="eyebrow">Nearest Classroom</span>
          <h1 className="disp h2">{kind === "pro" ? "Free training is for professional accounts" : "Becoming a model needs a student or 18+ account"}</h1>
          <span className="small muted">{kind === "pro" ? "You're signed in with a non-professional account. Sign in with your professional account to register for free training." : "You're signed in with a professional account. Professionals register for free hands-on training instead."}</span>
          <Link className="btn" href={kind === "pro" ? "/pro/sign-in" : other}>{kind === "pro" ? "Sign in as a professional" : "Register for Free Training"}</Link>
        </div>
      </div>
    );
  }

  const [terms, e] = await Promise.all([getTerms(), enrollmentFor(user.id, kind)]);
  const enrolledCurrent = e && e.status !== "removed" && e.termsVersion === terms.version;
  if (enrolledCurrent && sp.resign !== "1") redirect(`/classroom/${kind}/done`);
  const resign = Boolean(e && e.status !== "removed" && e.termsVersion !== terms.version);
  const [pre, minor] = await Promise.all([prefillFor(user.id, kind), kind === "model" ? isMinor(user.id) : false]);

  return (
    <div className="scr">
      <TopBar back={kind === "pro" ? "/pro/home" : "/account"} />
      <div className="body" style={{ gap: 14 }}>
        <ClassroomEnroll
          kind={kind}
          prefill={{ name: pre.name, email: pre.email, city: pre.city, zip: pre.zip, school: pre.school, student: pre.student, business: pre.business, category: pre.category, prefs: pre.prefs as Record<string, string | string[]>, allergies: pre.allergies }}
          terms={terms}
          riskTitle={RISK_TITLE}
          acks={ACKS}
          mediaText={MEDIA_TEXT[kind]}
          mediaNote={MEDIA_NOTE[kind]}
          choices={{ styles: STYLE_CHOICES, lengths: LENGTH_CHOICES, experience: EXPERIENCE_CHOICES, days: DAY_CHOICES, travel: TRAVEL_CHOICES, shirts: SHIRT_SIZES }}
          minor={minor}
          resign={resign}
          editHref={kind === "pro" ? "/pro/business" : "/account"}
        />
      </div>
    </div>
  );
}

function Start({ kind, who, go, label, ghost, link }: { kind: string; who: string; go: "signup" | "signin"; label: string; ghost?: boolean; link?: boolean }) {
  return (
    <form action={startClassroom}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="who" value={who} />
      <input type="hidden" name="go" value={go} />
      <button className={link ? "link small" : ghost ? "btn ghost" : "btn"} style={link ? { width: "100%", textAlign: "center" } : { width: "100%" }}>{label}</button>
    </form>
  );
}
