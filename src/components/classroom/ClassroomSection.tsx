import Link from "next/link";
import { classPath } from "@/lib/class-series";
import { cardsShown, myClassroom, phaseOf, fmtWhen, PRO_CARD, MODEL_CARD, type Kind } from "@/lib/classroom";
import { TZ } from "@/lib/time";

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const STATUS: Record<string, string> = { held: "Seat held", ready: "Ready to sign up", waiver: "Waiting for guardian", signed: "Signed up", standby: "Standby", released: "Released", given_up: "Gave up", cancelled: "Cancelled" };

/**
 * "My Nearest Classroom" on the student/customer Account page and the pro Home (#classroom): enrollment status,
 * signed agreement, re-sign when the Terms change, open workshops (with early access) and workshop history.
 */
export async function ClassroomSection({ userId, kind }: { userId: string; kind: Kind }) {
  const { enrolls, terms, published, holds } = await myClassroom(userId);
  const e = enrolls.find((x) => x.kind === kind && x.status !== "removed") ?? null;
  const side = kind === "pro" ? "pro" : "student";
  const card = kind === "pro" ? PRO_CARD : MODEL_CARD;
  if (!e) {
    if (!(await cardsShown())[kind]) return null;
    return (
      <div id="classroom" className="card" style={{ gap: 8, border: "1px solid #3a3326" }}>
        <span className="eyebrow" style={{ color: "#E3C58A" }}>Nearest Classroom</span>
        <b>{card.title}</b>
        <span className="small muted">{card.body}</span>
        <Link className="btn sm" href={`/classroom/${kind}`} style={{ alignSelf: "flex-start", width: "auto" }}>{card.button}</Link>
      </div>
    );
  }
  const old = e.termsVersion !== terms.version;
  const mine = holds.filter((h) => h.h.side === side);
  const open = published.slice(0, 4);
  return (
    <div id="classroom" className="card" style={{ gap: 10, border: "1px solid #3a3326" }}>
      <div className="row between"><span className="eyebrow" style={{ color: "#E3C58A" }}>My Nearest Classroom</span>
        <span className={`tag${e.status === "active" && !old ? "" : " mute"}`}>{e.status === "pending_guardian" ? "Waiting for parent/guardian" : e.status === "paused" ? "Paused" : old ? "Sign the updated Terms" : "Enrolled"}</span></div>
      <span className="small">{kind === "pro" ? "Enrolled for free hands-on training" : "Enrolled as a Nearest Model"} · since {day(e.createdAt)}</span>
      {old && e.status !== "pending_guardian" && (
        <div className="card warn small" style={{ gap: 6 }}><span>The Nearest Classroom Terms were updated. Read and sign the new version before your next workshop.</span>
          <Link className="btn sm" href={`/classroom/${kind}?resign=1`} style={{ alignSelf: "flex-start", width: "auto" }}>Read &amp; sign</Link></div>
      )}
      {e.status === "pending_guardian" && <Link className="link small" href={`/classroom/${kind}/done`}>We emailed your parent or guardian — send it again</Link>}
      {e.status === "active" && open.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl">Open workshops</span>
          {open.map((s) => {
            const ph = phaseOf(s);
            return (
              <Link key={s.id} href={classPath(s, side)} className="row between small" style={{ textDecoration: "none", color: "inherit", borderTop: "1px solid #1C1C1F", paddingTop: 6 }}>
                <span>{side === "pro" ? s.title : s.studentTitle ?? s.title}</span>
                <span className="xs muted">{ph === "early" ? `Early access · public ${fmtWhen(s.publicAt!)}` : ph === "soon" ? `Opens ${fmtWhen(s.earlyAccessAt!)}` : "Open"}</span>
              </Link>
            );
          })}
        </div>
      )}
      {mine.length > 0 && (
        <div className="col" style={{ gap: 4 }}>
          <span className="lbl">My workshops</span>
          {mine.slice(0, 6).map((h) => <span key={h.h.id} className="row between xs"><span>{side === "pro" ? h.s.title : h.s.studentTitle ?? h.s.title} · {day(h.d.startsAt)}</span><span className="muted">{STATUS[h.h.status] ?? h.h.status}</span></span>)}
        </div>
      )}
      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <Link className="link small" href={`/classroom/agreement/${e.id}`}>View my signed agreement</Link>
        <Link className="link small" href={`/classroom/${kind}?resign=1`}>Update my details</Link>
      </div>
    </div>
  );
}
