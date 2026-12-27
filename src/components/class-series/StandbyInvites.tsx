"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PRO_INVITE, STUDENT_INVITE } from "@/components/class-series/ClassAvailability";

/** A standby non-student's own invite links (2026-12-27): we know the student or hairstylist came from them. */
export function StandbyInvites({ studentLink, proLink }: { studentLink: string; proLink: string }) {
  const [done, setDone] = useState("");
  async function go(who: "student" | "pro") {
    const url = who === "pro" ? proLink : studentLink;
    const text = who === "pro" ? PRO_INVITE : STUDENT_INVITE;
    try {
      if (navigator.share) { await navigator.share({ text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setDone(who === "pro" ? "Invitation copied — paste it to a hairstylist you know." : "Invitation copied — paste it to a student you know.");
    } catch { /* closed the share sheet */ }
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <button type="button" className="btn ghost" onClick={() => go("student")}><Icon name="share" size="s" /> Invite a student</button>
      <button type="button" className="btn ghost" onClick={() => go("pro")}><Icon name="share" size="s" /> Invite a hairstylist</button>
      {done && <span className="xs muted" role="status">{done}</span>}
    </div>
  );
}
