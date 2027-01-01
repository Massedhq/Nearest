"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

/** Home page "Create Account" → a small sheet asking which account (2026-12-31, owner's home design). */
export function CreateAccountSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open]);
  const opt = (href: string, title: string, line: string) => (
    <Link href={href} className="hm-opt" onClick={() => setOpen(false)}><b>{title}</b><span>{line}</span></Link>
  );
  return (
    <>
      <button type="button" className="hm-create" onClick={() => setOpen(true)}>Create Account</button>
      {open && (
        <div className="hm-sheet" role="dialog" aria-modal="true" aria-label="Create an account" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="hm-sheet-in">
            <div className="hm-sheet-top"><b>Which account?</b><button type="button" onClick={() => setOpen(false)} aria-label="Close">✕</button></div>
            {opt("/sign-up", "I am a student", "Student prices, Model Calls and student rewards")}
            {opt("/join", "I am not a student", "18 or older — public Model Calls and services")}
            {opt("/pro/sign-up", "I am a professional", "List your services and build your clientele")}
          </div>
        </div>
      )}
    </>
  );
}
