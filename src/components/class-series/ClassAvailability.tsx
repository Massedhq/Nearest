"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";

type D = { id: string; label: string; proLeft: number; proSeats: number; studentLeft: number; studentSeats: number };

export const PRO_INVITE = "Build your portfolio with Nearest. Free class. Hair, tools and products provided.";
export const STUDENT_INVITE = "Get your hair done for FREE with Nearest. Hair included.";

/**
 * Free class availability (owner, 2026-12-25): both counters for the picked date — this page's side first and big,
 * the other side under it — plus "Invite a professional" / "Invite a student" share buttons for EVERYONE (no account
 * needed). Each invitation has its own message and its own side's link.
 */
export function ClassAvailability({ door, dates, proLink, studentLink, preview }: { door: "pro" | "student"; dates: D[]; proLink: string; studentLink: string; preview?: boolean }) {
  const [id, setId] = useState(dates[0]?.id ?? "");
  const [canShare, setCanShare] = useState(false);
  const [copied, setCopied] = useState<"" | "pro" | "student">("");
  useEffect(() => { setCanShare(typeof navigator !== "undefined" && "share" in navigator); }, []);
  const d = dates.find((x) => x.id === id) ?? dates[0];
  if (!d) return null;
  const mine = door === "pro"
    ? { label: "Professional seats", left: d.proLeft, total: d.proSeats }
    : { label: "Student model spots", left: d.studentLeft, total: d.studentSeats };
  const other = door === "pro"
    ? { label: "Student model spots", left: d.studentLeft, ask: "Know a student? Share this opportunity." }
    : { label: "Professional seats", left: d.proLeft, ask: "Know a hairstylist? Share this opportunity." };

  async function invite(who: "pro" | "student") {
    const url = who === "pro" ? proLink : studentLink;
    const text = `${who === "pro" ? PRO_INVITE : STUDENT_INVITE} ${url}`;
    if (preview) return;
    if (canShare) {
      try { await navigator.share({ title: "Nearest", text }); return; } catch { /* closed */ return; }
    }
    try { await navigator.clipboard.writeText(text); setCopied(who); setTimeout(() => setCopied(""), 2500); } catch { /* no clipboard */ }
  }
  const order: ("pro" | "student")[] = door === "pro" ? ["student", "pro"] : ["pro", "student"];

  return (
    <div className="card" style={{ gap: 12 }}>
      <span className="small muted">{d.label}</span>
      {dates.length > 1 && (
        <div className="chips">
          {dates.map((x) => (
            <button key={x.id} type="button" onClick={() => setId(x.id)} aria-pressed={x.id === d.id}
              style={{ border: `1px solid ${x.id === d.id ? "#EFEBE4" : "#333"}`, background: x.id === d.id ? "#EFEBE4" : "transparent", color: x.id === d.id ? "#000" : "inherit", borderRadius: 12, padding: "6px 10px", fontWeight: 700, fontSize: 12 }}>
              {x.label.replace(/^\w+, /, "")}
            </button>
          ))}
        </div>
      )}
      <div className="card" style={{ gap: 2, padding: 12 }}>
        <span className="xs muted">{mine.label}</span>
        <b style={{ fontSize: 22 }}>{mine.left > 0 ? `${mine.left} left` : "Full"}</b>
        <span className="xs muted">of {mine.total} available</span>
      </div>
      <div className="col" style={{ gap: 2, borderTop: "1px solid #2a2a2a", paddingTop: 10 }}>
        <span className="xs muted">{other.label}</span>
        <b>{other.left > 0 ? `${other.left} remaining` : "Full"}</b>
        <span className="small">{other.ask}</span>
      </div>
      <span className="b">Know someone who should be here?</span>
      {order.map((who) => (
        <button key={who} type="button" className="btn ghost" onClick={() => invite(who)} disabled={preview}>
          <Icon name="share" size="s" /> {copied === who ? "Invitation copied" : who === "pro" ? "Invite a professional" : "Invite a student"}
        </button>
      ))}
      {preview && <span className="xs muted">Preview — sharing works once the class is live.</span>}
    </div>
  );
}
