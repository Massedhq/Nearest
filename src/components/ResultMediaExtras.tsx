"use client";
import { useState } from "react";
import { upload } from "@vercel/blob/client";
import { Camera } from "./IdCapture";
import { Icon } from "./Icon";

type Item = { kind: "image" | "video"; url: string; preview: string };

/**
 * Finish step 2 extras (2026-12-14): after the required result photo, the client may add up to `photos` more photos
 * (live camera, retake anytime) and `videos` short video (up to `seconds` s, from the camera or their phone).
 * Sends a JSON list in the hidden field "extra"; the server checks every link and the video's real length.
 */
export function ResultMediaExtras({ userId, photos, videos, seconds, mb }: { userId: string; photos: number; videos: number; seconds: number; mb: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const nPhotos = items.filter((i) => i.kind === "image").length;
  const nVideos = items.filter((i) => i.kind === "video").length;

  async function savePhoto(dataUrl: string) {
    setOpen(false); setBusy("Uploading photo…"); setErr("");
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const b = await upload(`students/${userId}/results/${Date.now()}.jpg`, blob, { access: "public", handleUploadUrl: "/api/blob" });
      setItems((x) => [...x, { kind: "image", url: b.url, preview: dataUrl }]);
    } catch { setErr("That photo didn't upload. Check your connection and try again."); }
    finally { setBusy(""); }
  }

  function videoLength(file: File) {
    return new Promise<number>((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration || 0); };
      v.onerror = () => resolve(0);
      v.src = URL.createObjectURL(file);
    });
  }

  async function addVideo(file: File | undefined) {
    if (!file) return;
    setErr("");
    if (file.size > mb * 1024 * 1024) { setErr(`That video is too big. Videos can be up to ${mb} MB.`); return; }
    const secs = await videoLength(file);
    if (secs > seconds + 0.5) { setErr(`That video is ${Math.round(secs)} seconds. Videos can be up to ${seconds} seconds — trim it or record a shorter one.`); return; }
    setBusy("Uploading video…");
    try {
      const ext = /quicktime|mov/i.test(file.type) || /\.mov$/i.test(file.name) ? "mov" : "mp4";
      const b = await upload(`students/${userId}/results-video/${Date.now()}.${ext}`, file, { access: "public", handleUploadUrl: "/api/blob", multipart: file.size > 8 * 1024 * 1024 });
      setItems((x) => [...x, { kind: "video", url: b.url, preview: b.url }]);
    } catch { setErr("That video didn't upload. Check your connection and try again."); }
    finally { setBusy(""); }
  }

  return (
    <div className="card">
      <input type="hidden" name="extra" value={JSON.stringify(items.map(({ kind, url }) => ({ kind, url })))} />
      <span className="b">More photos or a video <span className="muted small">(optional)</span></span>
      <span className="small muted">Add up to {photos} more photos and {videos === 1 ? "one video" : `${videos} videos`} (up to {seconds} seconds).</span>
      {items.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(88px,1fr))", gap: 8 }}>
          {items.map((it, i) => (
            <div key={it.url} style={{ position: "relative", aspectRatio: "1", borderRadius: 12, overflow: "hidden", background: "#0A0A0B" }}>
              {it.kind === "image"
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={it.preview} alt={`Extra photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : <video src={it.preview} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
              {it.kind === "video" && <span className="xs b" style={{ position: "absolute", left: 6, bottom: 6, background: "rgba(0,0,0,.6)", padding: "2px 6px", borderRadius: 8 }}>Video</span>}
              <button type="button" className="xs" aria-label="Remove" onClick={() => setItems((x) => x.filter((y) => y.url !== it.url))}
                style={{ position: "absolute", top: 4, right: 4, background: "rgba(0,0,0,.65)", color: "#fff", border: 0, borderRadius: 999, width: 24, height: 24, cursor: "pointer" }}>✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="grid2">
        <button type="button" className="btn ghost" disabled={!!busy || nPhotos >= photos} onClick={() => setOpen(true)}><Icon name="camera" /> {nPhotos >= photos ? "Photos added" : "Add a photo"}</button>
        <label className="btn ghost" style={{ cursor: busy || nVideos >= videos ? "not-allowed" : "pointer", opacity: busy || nVideos >= videos ? 0.5 : 1 }}>
          {nVideos >= videos ? "Video added" : "Add a video"}
          <input type="file" accept="video/mp4,video/quicktime,video/*" capture="environment" disabled={!!busy || nVideos >= videos}
            onChange={(e) => { addVideo(e.target.files?.[0]); e.target.value = ""; }} style={{ display: "none" }} />
        </label>
      </div>
      {(busy || err) && <span className={`xs ${err ? "err" : "muted"}`}>{err || busy}</span>}
      {open && <Camera facing="user" allowFlip label="Extra photo" onCancel={() => setOpen(false)} onDone={savePhoto} />}
    </div>
  );
}
