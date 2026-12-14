"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { replaceReviewMedia } from "@/app/pro/review-media-actions";
import { REVIEW_VIDEO_MB, REVIEW_VIDEO_SECONDS, reviewMediaFolder } from "@/lib/review-media";

/** Pro: swap one of their own review photos/videos for a new one, in the same spot (2026-12-14). */
export function ReviewMediaReplace({ userId, bookingId, mediaId, kind }: { userId: string; bookingId: string; mediaId: string; kind: "image" | "video" }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr("");
    if (kind === "video") {
      if (file.size > REVIEW_VIDEO_MB * 1024 * 1024) { setErr(`Up to ${REVIEW_VIDEO_MB} MB.`); return; }
      const secs = await new Promise<number>((res) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => res(v.duration || 0); v.onerror = () => res(0); v.src = URL.createObjectURL(file); });
      if (secs > REVIEW_VIDEO_SECONDS + 0.5) { setErr(`Up to ${REVIEW_VIDEO_SECONDS} seconds.`); return; }
    }
    setBusy(true);
    try {
      const ext = (file.name.split(".").pop() || (kind === "video" ? "mp4" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "");
      const r = await upload(`${reviewMediaFolder(userId, bookingId, kind)}${Date.now()}.${ext}`, file, { access: "public", handleUploadUrl: "/api/blob", multipart: file.size > 8 * 1024 * 1024 });
      const res = await replaceReviewMedia(bookingId, mediaId, r.url);
      if (res.error) setErr(res.error);
      router.refresh();
    } catch { setErr("Upload failed. Try again."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  return (
    <>
      <button type="button" className="link xs" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Replacing…" : "Replace"}</button>
      <input ref={input} type="file" accept={kind === "video" ? "video/mp4,video/quicktime" : "image/*"} style={{ display: "none" }} onChange={(e) => pick(e.target.files?.[0])} />
      {err && <span className="xs err">{err}</span>}
    </>
  );
}
