"use client";
/* eslint-disable @next/next/no-img-element */
import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { saveDemo } from "@/app/admin/demo-actions";

type Svc = { name: string; price: string; minutes: string };
export type DemoInitial = {
  id?: string; displayName?: string; businessName?: string | null; photoUrl?: string | null; cityId?: number | null; categoryId?: number | null;
  bio?: string; specialties?: string[]; services?: { name: string; priceCents: number; minutes: number }[]; portfolio?: string[]; active?: boolean;
};

const TYPES = /^image\/(jpeg|png|webp)$/;

/** Create / edit one Marketplace Demo Profile. Photos upload straight to Blob, then the form saves everything at once. */
export function DemoForm({ userId, cities, categories, initial = {}, maxPortfolio, maxServices, capDollars }: {
  userId: string; cities: { id: number; name: string }[]; categories: { id: number; name: string }[]; initial?: DemoInitial; maxPortfolio: number; maxServices: number; capDollars: number;
}) {
  const [state, action, pending] = useActionState(saveDemo, {});
  const [photo, setPhoto] = useState(initial.photoUrl ?? "");
  const [portfolio, setPortfolio] = useState<string[]>(initial.portfolio ?? []);
  const [services, setServices] = useState<Svc[]>((initial.services ?? []).map((s) => ({ name: s.name, price: String(s.priceCents / 100), minutes: String(s.minutes) })).concat(initial.services?.length ? [] : [{ name: "", price: "", minutes: "60" }]));
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const photoIn = useRef<HTMLInputElement>(null);
  const portIn = useRef<HTMLInputElement>(null);

  async function put(f: File, kind: string) {
    if (!TYPES.test(f.type)) throw new Error("Use JPG, PNG or WebP photos.");
    if (f.size > 15 * 1024 * 1024) throw new Error("A photo is over 15 MB.");
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const r = await upload(`students/${userId}/demo/${kind}-${Date.now()}.${ext}`, f, { access: "public", handleUploadUrl: "/api/blob", contentType: f.type });
    return r.url;
  }
  async function pickPhoto(f?: File) {
    if (!f) return;
    setErr(""); setBusy("Uploading the photo…");
    try { setPhoto(await put(f, "photo")); } catch (e) { setErr((e as Error).message || "Upload failed."); } finally { setBusy(""); if (photoIn.current) photoIn.current.value = ""; }
  }
  async function pickPortfolio(files: FileList | null) {
    if (!files?.length) return;
    const room = maxPortfolio - portfolio.length;
    if (room <= 0) { setErr(`Up to ${maxPortfolio} portfolio photos.`); return; }
    setErr(""); setBusy("Uploading photos…");
    try {
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, room)) urls.push(await put(f, "work"));
      setPortfolio((p) => [...p, ...urls]);
    } catch (e) { setErr((e as Error).message || "Upload failed."); } finally { setBusy(""); if (portIn.current) portIn.current.value = ""; }
  }
  const setSvc = (i: number, k: keyof Svc, v: string) => setServices((s) => s.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <form action={action} className="col" style={{ gap: 14 }}>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="photoUrl" value={photo} />
      <input type="hidden" name="portfolio" value={JSON.stringify(portfolio)} />
      <input type="hidden" name="services" value={JSON.stringify(services)} />

      <div className="card" style={{ gap: 12 }}>
        <span className="eyebrow">Profile</span>
        <div className="row" style={{ gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={() => photoIn.current?.click()} style={{ width: 96, height: 96, borderRadius: 48, overflow: "hidden", border: "1px dashed #3a3a3e", background: "#111114", color: "#9a958d", padding: 0, cursor: "pointer", flex: "none" }}>
            {photo ? <img src={photo} alt="Profile photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span className="xs">+ Photo</span>}
          </button>
          <input ref={photoIn} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          <span className="col" style={{ gap: 6 }}>
            <button type="button" className="link small" style={{ textAlign: "left" }} onClick={() => photoIn.current?.click()}>{photo ? "Replace photo" : "Upload a photo"}</button>
            {photo && <button type="button" className="link small" style={{ textAlign: "left" }} onClick={() => setPhoto("")}>Remove photo</button>}
            <span className="xs muted">Use photos you have the rights to — never a real professional&apos;s social media photo.</span>
          </span>
        </div>
        <label className="field"><span>Professional&apos;s name</span><input name="displayName" defaultValue={initial.displayName ?? ""} maxLength={80} required /></label>
        <label className="field"><span>Business name</span><input name="businessName" defaultValue={initial.businessName ?? ""} maxLength={80} /></label>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <label className="field" style={{ flex: 1, minWidth: 180 }}><span>City</span>
            <select name="cityId" defaultValue={initial.cityId ? String(initial.cityId) : ""} required><option value="" disabled>Choose…</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field" style={{ flex: 1, minWidth: 180 }}><span>Service category</span>
            <select name="categoryId" defaultValue={initial.categoryId ? String(initial.categoryId) : ""} required><option value="" disabled>Choose…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <label className="field"><span>Biography</span><textarea name="bio" defaultValue={initial.bio ?? ""} maxLength={600} rows={3} /></label>
        <label className="field"><span>Specialties (separate with commas)</span><input name="specialties" defaultValue={(initial.specialties ?? []).join(", ")} placeholder="Silk press, Trims, Heat-safe styling" /></label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={initial.active ?? false} /> <span>Active — show this sample profile on the site</span></label>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Services &amp; student prices</span>
        <span className="xs muted">Student price, booking fee included. Up to ${capDollars} each.</span>
        {services.map((s, i) => (
          <div key={i} className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <label className="field" style={{ flex: 2, minWidth: 160 }}><span>Service</span><input value={s.name} onChange={(e) => setSvc(i, "name", e.target.value)} maxLength={80} /></label>
            <label className="field" style={{ flex: 1, minWidth: 90 }}><span>Price $</span><input value={s.price} onChange={(e) => setSvc(i, "price", e.target.value)} inputMode="decimal" /></label>
            <label className="field" style={{ flex: 1, minWidth: 90 }}><span>Minutes</span><input value={s.minutes} onChange={(e) => setSvc(i, "minutes", e.target.value)} inputMode="numeric" /></label>
            <button type="button" className="link xs" style={{ paddingBottom: 12 }} onClick={() => setServices((x) => x.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        {services.length < maxServices && <button type="button" className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} onClick={() => setServices((x) => [...x, { name: "", price: "", minutes: "60" }])}>+ Add a service</button>}
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Portfolio photos · {portfolio.length} of {maxPortfolio}</span>
        {portfolio.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
            {portfolio.map((u, i) => (
              <div key={u} className="col" style={{ gap: 4 }}>
                <img src={u} alt={`Portfolio ${i + 1}`} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />
                <span className="row between">
                  <button type="button" className="link xs" disabled={i === 0} onClick={() => setPortfolio((p) => { const c = [...p]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>←</button>
                  <button type="button" className="link xs" onClick={() => setPortfolio((p) => p.filter((x) => x !== u))}>Remove</button>
                </span>
              </div>
            ))}
          </div>
        )}
        <input ref={portIn} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => pickPortfolio(e.target.files)} />
        {portfolio.length < maxPortfolio && <button type="button" className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} onClick={() => portIn.current?.click()}>+ Upload portfolio photos</button>}
        <span className="xs muted">The first 3 show on the result card.</span>
      </div>

      {busy && <span className="small muted">{busy}</span>}
      {(err || state.error) && <p className="err" role="alert" style={{ margin: 0 }}>{err || state.error}</p>}
      <button className="btn" style={{ width: "auto", alignSelf: "flex-start" }} disabled={pending || !!busy}>{pending ? "Saving…" : initial.id ? "Save changes" : "Create profile"}</button>
    </form>
  );
}
