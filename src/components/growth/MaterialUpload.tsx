"use client";
import { useState } from "react";
import { upload } from "@vercel/blob/client";
import { addGrowthMaterial } from "@/app/admin/growth-actions";

/** Main owner: upload a flyer/graphic/video straight to storage, then save it as an approved partner material. */
export function MaterialUpload({ userId }: { userId: string }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function pick(f: File | undefined) {
    if (!f) return;
    setErr(""); setBusy(true);
    try {
      const ext = (f.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const r = await upload(`growth/${userId}/material/${Date.now()}.${ext}`, f, { access: "public", handleUploadUrl: "/api/blob", multipart: f.size > 8_000_000 });
      setUrl(r.url); setName(f.name);
    } catch (e) { setErr((e as Error).message || "Upload failed."); }
    setBusy(false);
  }
  return (
    <form action={addGrowthMaterial} className="col" style={{ gap: 10 }}>
      <label className="field"><span>Title</span><input name="title" required maxLength={120} placeholder="Professional flyer" /></label>
      <label className="field"><span>Short description (optional)</span><input name="description" maxLength={300} /></label>
      <label className="btn ghost sm" style={{ width: "auto", cursor: "pointer", alignSelf: "flex-start" }}>{busy ? "Uploading…" : url ? "Choose a different file" : "Choose file (PDF, image, MP4, ZIP)"}
        <input type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,application/zip" onChange={(e) => pick(e.target.files?.[0])} /></label>
      {name && <span className="xs muted">{name}</span>}
      {err && <span className="err small">{err}</span>}
      <input type="hidden" name="url" value={url} /><input type="hidden" name="fileName" value={name} />
      <button className="btn sm" style={{ width: "auto" }} disabled={!url || busy}>Add material</button>
    </form>
  );
}
