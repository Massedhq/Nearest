"use client";
import { useState } from "react";
import { ActionForm } from "./ActionForm";
import { addNearestCard } from "@/app/card-actions";
import { TapCardButton, type CardFill } from "./TapCardButton";

/**
 * Add a Nearest Card: 16-digit number from the front + the 3 or 4 digit code from the back.
 * "Tap my card" (Android, Web NFC, 2026-12-22) fills both in — the code shows as dots and the form sends a short-lived
 * key instead of the code (the code never reaches the phone).
 */
export function NearestCardForm({ back, label = "Activate & save to my account" }: { back: string; label?: string }) {
  const [num, setNum] = useState("");
  const [code, setCode] = useState("");
  const [tapKey, setTapKey] = useState<{ token: string; dots: number } | null>(null);
  const show = (v: string) => v.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
  const fill = (f: CardFill) => { setNum(show(f.number)); setCode(""); setTapKey({ token: f.token, dots: f.dots }); };
  return (
    <ActionForm action={addNearestCard} submitLabel={label} buttonClass="btn sm" className="col g12">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="tap" value={tapKey?.token ?? ""} />
      <TapCardButton onFill={fill} />
      <div className="field">
        <label htmlFor="nc-number">Voucher or card number (16 digits)</label>
        <input id="nc-number" name="number" inputMode="numeric" autoComplete="off" placeholder="8877 0000 0000 0000" value={num} onChange={(e) => { setTapKey(null); setNum(show(e.target.value)); }} required />
      </div>
      <div className="field">
        <label htmlFor="nc-code">Security code (3 or 4 digits)</label>
        {tapKey
          ? <input id="nc-code" readOnly value={"•".repeat(tapKey.dots)} aria-label="Security code (filled in from your card)" style={{ maxWidth: 140, letterSpacing: ".3em" }} />
          : <input id="nc-code" name="code" inputMode="numeric" autoComplete="off" placeholder="327" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} required style={{ maxWidth: 140 }} />}
      </div>
    </ActionForm>
  );
}
