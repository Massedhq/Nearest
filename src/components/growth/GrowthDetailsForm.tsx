"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { US_STATES } from "@/lib/markets";

type Initial = { first: string; last: string; email: string; phone: string; dob: string; display: string };

/** Shrinks a photo on the phone to a JPEG (longest side 1600px) before it's sent. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("photo"))), "image/jpeg", 0.86));
  } finally { URL.revokeObjectURL(url); }
}

/** Step 2: the partner profile. The photo is required and stays private. Sent to /api/growth/profile. */
export function GrowthDetailsForm({ initial, invitedBy }: { initial: Initial; invitedBy: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [focus, setFocus] = useState("both");

  async function pick(f: File | undefined) {
    if (!f) return;
    setError("");
    try { const b = await shrinkPhoto(f); setPhoto(b); setPreview(URL.createObjectURL(b)); } catch { setError("That photo couldn't be read. Try a JPEG or PNG."); }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!photo) return setError("Add a photo of yourself. It stays private.");
    const fd = new FormData(e.currentTarget);
    fd.set("photo", photo, "photo.jpg");
    fd.set("focus", focus);
    setBusy(true);
    try {
      const r = await fetch("/api/growth/profile", { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok || j.error) { setError(j.error ?? "Something went wrong. Try again."); setBusy(false); return; }
      router.push("/growth/dashboard?welcome=1");
    } catch { setError("Couldn't reach Nearest. Check your connection and try again."); setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="col" style={{ gap: 14 }}>
      <h1 className="disp h2" style={{ margin: 0 }}>Your partner profile</h1>
      {invitedBy && <p className="small muted p">Invited by {invitedBy}.</p>}
      <div className="row" style={{ gap: 14, alignItems: "center" }}>
        {preview ? <img src={preview} alt="Your photo" className="avatar-ph" style={{ width: 72, height: 72, borderRadius: 36 }} /> : <span className="avatar-ph" style={{ width: 72, height: 72, borderRadius: 36 }} />}
        <div className="col" style={{ gap: 4 }}>
          <label className="btn ghost sm" style={{ width: "auto", cursor: "pointer" }}>{preview ? "Change photo" : "Add your photo"}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} /></label>
          <span className="xs muted">Required. Private — shown publicly only if you agree later.</span>
        </div>
      </div>
      <div className="grid2">
        <div className="field"><label htmlFor="first">Legal first name</label><input id="first" name="first" defaultValue={initial.first} required autoComplete="given-name" /></div>
        <div className="field"><label htmlFor="last">Legal last name</label><input id="last" name="last" defaultValue={initial.last} required autoComplete="family-name" /></div>
      </div>
      <div className="field"><label htmlFor="display">Display name</label><input id="display" name="display" defaultValue={initial.display} required maxLength={40} /><span className="xs muted">What you&apos;re called in your dashboard and partner emails.</span></div>
      <div className="field"><label htmlFor="email">Email (verified)</label><input id="email" value={initial.email} readOnly /></div>
      <div className="field"><label htmlFor="phone">Mobile number</label><input id="phone" name="phone" type="tel" defaultValue={initial.phone} required autoComplete="tel" /><span className="xs muted">For your records. Nearest never sends text messages.</span></div>
      <div className="field"><label htmlFor="dob">Date of birth</label><input id="dob" name="dob" type="date" defaultValue={initial.dob} required /></div>
      <div className="grid2">
        <div className="field"><label htmlFor="city">City</label><input id="city" name="city" required autoComplete="address-level2" /></div>
        <div className="field"><label htmlFor="state">State</label><select id="state" name="state" defaultValue="TX">{US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="zip">ZIP code</label><input id="zip" name="zip" inputMode="numeric" maxLength={5} required autoComplete="postal-code" /></div>
      <div className="field">
        <label>Who will you bring to Nearest?</label>
        <div className="row" style={{ gap: 8 }}>
          {[["pro", "Professionals"], ["customer", "Students & customers"], ["both", "Both"]].map(([v, l]) => (
            <button key={v} type="button" className={focus === v ? "chip on" : "chip"} onClick={() => setFocus(v)} aria-pressed={focus === v}>{l}</button>
          ))}
        </div>
        <span className="xs muted">You can change this any time.</span>
      </div>
      <details className="card" style={{ gap: 10 }}>
        <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Social media and website (optional)</summary>
        <div className="grid2">
          <div className="field"><label htmlFor="instagram">Instagram</label><input id="instagram" name="instagram" placeholder="@yourname" /></div>
          <div className="field"><label htmlFor="tiktok">TikTok</label><input id="tiktok" name="tiktok" placeholder="@yourname" /></div>
          <div className="field"><label htmlFor="facebook">Facebook</label><input id="facebook" name="facebook" /></div>
          <div className="field"><label htmlFor="youtube">YouTube</label><input id="youtube" name="youtube" /></div>
        </div>
        <div className="field"><label htmlFor="website">Website or other link</label><input id="website" name="website" type="url" placeholder="https://" /></div>
      </details>
      <input type="text" name="company" tabIndex={-1} autoComplete="off" hidden aria-hidden="true" />
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Continue"}</button>
      <p className="xs muted p">Next, Nearest reviews your account. Once you&apos;re approved you&apos;ll sign your agreements and get your links. No payment or bank details are needed now.</p>
    </form>
  );
}
