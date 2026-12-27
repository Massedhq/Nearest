"use client";
import { useState } from "react";

/** A delete/remove button that asks once ("Delete this? Yes / No") before the form is sent. */
export function HubConfirm({ label, ask }: { label: string; ask: string }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className="btn ghost sm" onClick={() => setSure(true)}>{label}</button>;
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="sm b">{ask}</span>
      <button type="submit" className="btn sm" style={{ background: "#A32D2D" }}>Yes</button>
      <button type="button" className="btn ghost sm" onClick={() => setSure(false)}>No</button>
    </span>
  );
}
