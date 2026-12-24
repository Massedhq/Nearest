"use client";
import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { checkServiceVideo } from "@/app/pro/actions";
import { FIT_MAX_ZOOM, WHOLE, fitFor, fitTransform, frameRatio, type Fit } from "@/lib/photo-fit";

const MIN = 1, MAX = 3, VIDEO_SECONDS = 60, VIDEO_MB = 200;

/**
 * Model Call inspiration media (2026-11-20, owner): 1–3 photos REQUIRED (the look being practiced), plus one optional
 * video up to 60 seconds. Fills hidden "photoUrls" (one per photo) and "videoUrl" fields.
 * 2026-12-23 (owner): "How it shows on your card" — each photo shows whole by default; the pro can drag + zoom it
 * (hidden "photoFit" JSON, src/lib/photo-fit.ts). The video plays from the small 360° tile on the card's photo.
 */
export function ModelCallPhoto({ userId, photos: start = [], video: startVideo = "", fits: startFits }: { userId: string; photos?: string[]; video?: string; fits?: Record<string, Fit> }) {
  const [photos, setPhotos] = useState<string[]>(start.slice(0, MAX));
  const [fits, setFits] = useState<Record<string, Fit>>(startFits ?? {});
  const [sel, setSel] = useState(0);
  const [video, setVideo] = useState(startVideo);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function addPhotos(files: FileList | null) {
    const list = Array.from(files ?? []).slice(0, MAX - photos.length);
    if (!list.length) return;
    setErr("");
    try {
      for (const [i, f] of list.entries()) {
        if (!f.type.startsWith("image/")) { setErr("Photos only here — add a video below."); continue; }
        setBusy(`Uploading photo ${i + 1} of ${list.length}…`);
        const b = await upload(`pros/${userId}/modelcalls/${Date.now()}-${f.name.replace(/[^a-z0-9.]/gi, "")}`, f, { access: "public", handleUploadUrl: "/api/blob" });
        setPhotos((p) => [...p, b.url].slice(0, MAX));
      }
    } catch { setErr("A photo didn't upload. Try again."); } finally { setBusy(""); }
  }

  async function addVideo(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setErr("");
    const type = f.type || (f.name.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4");
    if (!["video/mp4", "video/quicktime"].includes(type)) return setErr("Use an MP4, or a video straight from your phone's camera.");
    if (f.size > VIDEO_MB * 1024 * 1024) return setErr(`That video is over ${VIDEO_MB} MB. Trim it and try again.`);
    try {
      const b = await upload(`pros/${userId}/look-video/${Date.now()}.${type === "video/quicktime" ? "mov" : "mp4"}`, f, {
        access: "public", handleUploadUrl: "/api/blob", contentType: type, onUploadProgress: (p) => setBusy(`Uploading video… ${Math.round(p.percentage)}%`),
      });
      setBusy("Checking the length…");
      const r = await checkServiceVideo(b.url);
      if (r.error) setErr(r.error); else setVideo(b.url);
    } catch { setErr("The video didn't upload. Try again."); } finally { setBusy(""); }
  }

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="mc-photos">Inspiration photos <span className="muted">(required — {MIN} to {MAX})</span></label>
        {photos.map((u) => <input key={u} type="hidden" name="photoUrls" value={u} />)}
        <input type="hidden" name="photoFit" value={JSON.stringify(fits)} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          {photos.map((u, i) => (
            <div key={u} style={{ position: "relative", aspectRatio: "4 / 5", borderRadius: 14, overflow: "hidden", background: "#1C1C1F" }}>
              <button type="button" onClick={() => setSel(i)} aria-label={`Adjust how photo ${i + 1} shows`} style={{ all: "unset", position: "absolute", inset: 0, cursor: "pointer", outline: Math.min(sel, photos.length - 1) === i ? "3px solid #ECE8E1" : "none", outlineOffset: -3, borderRadius: 14 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`Inspiration photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </button>
              {i === 0 && <span style={{ position: "absolute", left: 6, top: 6, background: "rgba(10,10,10,.75)", color: "#ECE8E1", fontSize: 10, fontWeight: 800, letterSpacing: ".08em", padding: "3px 7px", borderRadius: 8 }}>COVER</span>}
              <button type="button" onClick={() => setPhotos((p) => p.filter((x) => x !== u))} aria-label={`Remove photo ${i + 1}`}
                style={{ position: "absolute", right: 6, top: 6, width: 28, height: 28, borderRadius: 14, border: 0, background: "rgba(10,10,10,.75)", color: "#ECE8E1", cursor: "pointer" }}>×</button>
            </div>
          ))}
          {photos.length < MAX && (
            <label htmlFor="mc-photos" style={{ aspectRatio: "4 / 5", borderRadius: 14, border: "1.5px dashed #6B6760", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, cursor: "pointer", fontSize: 12, textAlign: "center", padding: 6 }}>
              <span style={{ fontSize: 26, lineHeight: 1 }}>+</span>{photos.length ? "Add another" : "Add photo"}
            </label>
          )}
        </div>
        <input id="mc-photos" type="file" accept="image/*" multiple hidden disabled={Boolean(busy)} onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
        <span className="xs muted">Show the exact look you&apos;re practicing. The first photo is the cover.</span>
      </div>
      {photos.length > 0 && (() => {
        const i = Math.min(sel, photos.length - 1), u = photos[i];
        return <FitEditor key={u} url={u} cover={photos[0]} n={i + 1} fit={fitFor(fits, u)} onChange={(f) => setFits((o) => ({ ...o, [u]: f }))} />;
      })()}
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="mc-video">Video <span className="muted">(optional — up to {VIDEO_SECONDS} seconds; plays from the small 360° tile on your photo)</span></label>
        <input type="hidden" name="videoUrl" value={video} />
        {video ? (
          <div className="row" style={{ gap: 10, alignItems: "center" }}>
            <video src={video} muted playsInline preload="metadata" style={{ width: 96, height: 120, objectFit: "cover", borderRadius: 12, background: "#000" }} />
            <button type="button" className="btn ghost sm" onClick={() => setVideo("")}>Remove video</button>
          </div>
        ) : <input id="mc-video" type="file" accept="video/mp4,video/quicktime" disabled={Boolean(busy)} onChange={(e) => { addVideo(e.target.files); e.target.value = ""; }} />}
      </div>
      <span className={`xs ${err ? "err" : "muted"}`} role={err ? "alert" : undefined}>{err || busy || (photos.length < MIN ? "Add at least one inspiration photo to publish." : "")}</span>
    </div>
  );
}

/** Preview of one photo exactly as the card shows it: drag to move, slide to zoom, or show the whole photo. */
function FitEditor({ url, cover, n, fit, onChange }: { url: string; cover: string; n: number; fit: Fit; onChange: (f: Fit) => void }) {
  const [shape, setShape] = useState<number>(4 / 5);
  useEffect(() => { const im = new Image(); im.onload = () => setShape(frameRatio(im.naturalWidth, im.naturalHeight)); im.src = cover; }, [cover]);
  const box = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const clamp = (v: number) => Math.max(-50, Math.min(50, Math.round(v * 10) / 10));
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="small b">How photo {n} shows on your card</span>
      <div ref={box} role="img" aria-label={`Photo ${n} on the card — drag to move`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, fx: fit.x, fy: fit.y }; }}
        onPointerMove={(e) => {
          const d = drag.current, b = box.current; if (!d || !b) return;
          onChange({ ...fit, x: clamp(d.fx + ((e.clientX - d.x) / b.clientWidth) * 100), y: clamp(d.fy + ((e.clientY - d.y) / b.clientHeight) * 100) });
        }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        style={{ position: "relative", width: "100%", aspectRatio: String(shape), maxHeight: "60svh", borderRadius: 14, overflow: "hidden", background: "#000", outline: "2px solid #ECE8E1", touchAction: "none", cursor: "grab" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" aria-hidden="true" draggable={false} style={{ position: "absolute", inset: -24, width: "calc(100% + 48px)", height: "calc(100% + 48px)", objectFit: "cover", filter: "blur(20px) brightness(.55)", pointerEvents: "none" }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" draggable={false}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", transform: fitTransform(fit), pointerEvents: "none" }} />
        <span style={{ position: "absolute", left: 8, bottom: 8, background: "rgba(10,10,10,.75)", color: "#ECE8E1", fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 999 }}>Drag to move</span>
      </div>
      <label className="row between small" htmlFor={`fit-z-${n}`}><span>Zoom</span><span className="muted xs">Whole photo ← → Closer</span></label>
      <input id={`fit-z-${n}`} type="range" min={1} max={FIT_MAX_ZOOM} step={0.05} value={fit.z} onChange={(e) => onChange({ ...fit, z: Number(e.target.value) })} />
      <button type="button" className="btn ghost sm" onClick={() => onChange(WHOLE)} disabled={fit.z === 1 && !fit.x && !fit.y}>Show whole photo</button>
      {n > 1 && <span className="xs muted">The card takes the shape of your first photo.</span>}
    </div>
  );
}
