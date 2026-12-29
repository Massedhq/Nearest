"use client";
/* eslint-disable @next/next/no-img-element */
import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { saveTrendingStyle } from "@/app/admin/trending-actions";

type Initial = { id?: string; title?: string; photoUrl?: string; source?: string; postUrl?: string | null; categoryId?: number | null; showUntil?: string };

/** Admin → Trending Styles → Add a trending style (or edit one). The photo uploads first, then the form saves. */
export function TrendingStyleForm({ userId, categories, sources, initial = {} }: { userId: string; categories: { id: number; name: string }[]; sources: [string, string][]; initial?: Initial }) {
  const [state, action, pending] = useActionState(saveTrendingStyle, {});
  const [photo, setPhoto] = useState(initial.photoUrl ?? "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setErr("");
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setErr("Use a JPG, PNG or WebP photo."); return; }
    if (f.size > 15 * 1024 * 1024) { setErr("That photo is over 15 MB."); return; }
    try {
      setBusy("Uploading…");
      const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
      const r = await upload(`students/${userId}/trending/${Date.now()}.${ext}`, f, { access: "public", handleUploadUrl: "/api/blob", contentType: f.type });
      setPhoto(r.url);
    } catch (e) {
      setErr((e as Error).message || "Upload failed. Try again.");
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  }

  return (
    <form action={action} className="col" style={{ gap: 12 }}>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="photoUrl" value={photo} />
      <div className="row" style={{ gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
        <button type="button" onClick={() => input.current?.click()} style={{ width: 132, height: 176, borderRadius: 16, border: "1px dashed #3a3a3e", background: "#111114", overflow: "hidden", padding: 0, cursor: "pointer", color: "#9a958d", flex: "none" }}>
          {photo ? <img src={photo} alt="Style photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span className="small">{busy || "+ Add the photo"}</span>}
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <div className="col grow" style={{ gap: 10, minWidth: 220 }}>
          <label className="field"><span>Style name</span><input name="title" defaultValue={initial.title ?? ""} placeholder="3D Flower Nails" maxLength={80} required /></label>
          <label className="field"><span>Service type</span>
            <select name="categoryId" defaultValue={initial.categoryId ? String(initial.categoryId) : ""}><option value="">Any service</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field"><span>Where it&apos;s trending</span>
            <select name="source" defaultValue={initial.source ?? "instagram"}>{sources.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        </div>
      </div>
      {photo && <button type="button" className="link xs" style={{ alignSelf: "flex-start" }} onClick={() => input.current?.click()}>{busy || "Change the photo"}</button>}
      <label className="field"><span>Link to the post (optional — only you see it)</span><input name="postUrl" defaultValue={initial.postUrl ?? ""} placeholder="https://www.instagram.com/p/…" inputMode="url" /></label>
      <label className="field"><span>Show until (optional — empty = until you take it down)</span><input type="date" name="showUntil" defaultValue={initial.showUntil ?? ""} /></label>
      <label className="check"><input type="checkbox" name="permission" /> <span>I have permission to use this photo, or it&apos;s my own photo or a Nearest professional&apos;s own work.</span></label>
      {(err || state.error) && <p className="err" role="alert" style={{ margin: 0 }}>{err || state.error}</p>}
      <button className="btn" style={{ width: "auto", alignSelf: "flex-start" }} disabled={pending || !!busy}>{pending ? "Saving…" : initial.id ? "Save changes" : "Add to Trending"}</button>
    </form>
  );
}
