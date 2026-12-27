"use client";
import { useState } from "react";

/** Share the student model call with a student friend (same invitation wording as the class page). */
export function InviteStudentButton({ url }: { url: string }) {
  const [done, setDone] = useState("");
  const text = "Get your hair done for FREE with Nearest. Hair included.";
  async function go() {
    try {
      if (navigator.share) { await navigator.share({ text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setDone("Invitation copied — paste it to your student friend.");
    } catch { /* closed the share sheet */ }
  }
  return (
    <>
      <button type="button" className="btn" onClick={go}>Invite a student</button>
      {done && <span className="xs muted" role="status">{done}</span>}
    </>
  );
}
