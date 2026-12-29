import Link from "next/link";
import { PRO_CARD, MODEL_CARD, cardsShown } from "@/lib/classroom";

/**
 * Nearest Classroom cards (2026-12-28, owner wording) inside each front-page door's browse page:
 * I am a professional → Register for FREE Hands-On Training; I am a student / I am not a student → Become a Nearest Model.
 */
export async function ClassroomCard({ kind, who }: { kind: "pro" | "model"; who?: "student" | "public" }) {
  // The owner can hide either card (Admin → Model & Professional Sign-Up → Show on the site).
  if (!(await cardsShown())[kind]) return null;
  const href = kind === "pro" ? "/classroom/pro" : `/classroom/model?who=${who ?? "student"}`;
  if (kind === "pro") {
    return (
      <div className="card" style={{ gap: 10, border: "1px solid #3a3326" }}>
        <span className="eyebrow" style={{ color: "#E3C58A" }}>Nearest Classroom</span>
        <h2 className="disp h2" style={{ margin: 0 }}>{PRO_CARD.title}</h2>
        <span className="small muted">{PRO_CARD.body}</span>
        <span className="small">✓ {PRO_CARD.provided}</span>
        <span className="small">✓ {PRO_CARD.fees}</span>
        <Link className="btn" href={href}>{PRO_CARD.button}</Link>
      </div>
    );
  }
  return (
    <div className="card" style={{ gap: 10, border: "1px solid #3a3326" }}>
      <span className="eyebrow" style={{ color: "#E3C58A" }}>Nearest Classroom</span>
      <h2 className="disp h2" style={{ margin: 0 }}>{MODEL_CARD.title}</h2>
      <span className="small muted">{MODEL_CARD.body}</span>
      <div className="col" style={{ gap: 4 }}>{MODEL_CARD.points.map((p) => <span key={p} className="small">✓ {p}</span>)}</div>
      <Link className="btn" href={href}>{MODEL_CARD.button}</Link>
    </div>
  );
}
