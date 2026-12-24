"use client";
import { useEffect, useRef, useState } from "react";
import { LookVideoTile } from "./LookVideoTile";
import { clampFit, fitFor, fitTransform, frameRatio, type Fit } from "@/lib/photo-fit";

/**
 * Model Call inspiration gallery (2026-11-20; photo fix 2026-12-23, owner): swipe through 1–3 photos of the look with
 * dots and a "2 / 3" counter. Each photo shows WHOLE (never cut to the middle) over a soft blurred copy of itself; the
 * frame takes the cover photo's shape, so a long photo gets a long card (9:16 tallest, never taller than the screen).
 * The pro can move/zoom each photo (fits). The optional video plays from the small 360° tile in the bottom-right
 * (LookVideoTile) — not as a slide.
 */
export function ModelCallGallery({ photos, video, alt, ratio = "4 / 5", radius = 18, fits }: { photos: string[]; video?: string | null; alt: string; ratio?: string; radius?: number; fits?: Record<string, Fit> | null }) {
  const [at, setAt] = useState(0);
  const [shape, setShape] = useState<number | null>(null);
  const [ratios, setRatios] = useState<Record<string, number>>({}); // each photo's own width/height, to keep it inside the frame
  const [playing, setPlaying] = useState(false);
  const track = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPlaying(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing]);
  if (!photos.length && !video) return null;
  const go = (i: number) => { const t = track.current; if (t) t.scrollTo({ left: i * t.clientWidth, behavior: "smooth" }); };
  return (
    <div style={{ position: "relative", borderRadius: radius, overflow: "hidden", background: "#111" }}>
      <div ref={track} onScroll={(e) => { const t = e.currentTarget; setAt(Math.round(t.scrollLeft / Math.max(1, t.clientWidth))); }}
        style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", aspectRatio: shape ? String(shape) : ratio, maxHeight: "78svh" }}>
        {photos.map((url, i) => (
          <div key={url} style={{ flex: "0 0 100%", scrollSnapAlign: "center", position: "relative", overflow: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" aria-hidden="true" loading={i ? "lazy" : "eager"} style={{ position: "absolute", inset: -24, width: "calc(100% + 48px)", height: "calc(100% + 48px)", objectFit: "cover", filter: "blur(20px) brightness(.55)" }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`${alt} — inspiration ${i + 1}`} loading={i ? "lazy" : "eager"}
              onLoad={(e) => {
                const w = e.currentTarget.naturalWidth, h = e.currentTarget.naturalHeight;
                if (w && h) setRatios((r) => ({ ...r, [url]: w / h }));
                if (i === 0) setShape(frameRatio(w, h));
              }}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", transform: fitTransform(clampFit(fitFor(fits, url), ratios[url], shape)), display: "block" }} />
          </div>
        ))}
        {!photos.length && video && <div style={{ flex: "0 0 100%", background: "#000" }} />}
      </div>
      <span style={{ position: "absolute", left: 10, top: 10, background: "rgba(10,10,10,.72)", color: "#F4F1EA", fontSize: 10, fontWeight: 800, letterSpacing: ".12em", padding: "5px 9px", borderRadius: 999, textTransform: "uppercase" }}>Inspiration</span>
      {photos.length > 1 && (
        <>
          <span style={{ position: "absolute", right: 10, top: 10, background: "rgba(10,10,10,.72)", color: "#F4F1EA", fontSize: 11, fontWeight: 700, padding: "4px 9px", borderRadius: 999 }}>{Math.min(at + 1, photos.length)} / {photos.length}</span>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 10, display: "flex", justifyContent: "center", gap: 6, pointerEvents: "none" }}>
            {photos.map((url, i) => (
              <button key={url} type="button" aria-label={`Show photo ${i + 1}`} onClick={() => go(i)}
                style={{ pointerEvents: "auto", width: i === at ? 22 : 8, height: 8, borderRadius: 4, border: 0, padding: 0, cursor: "pointer", background: i === at ? "#F4F1EA" : "rgba(244,241,234,.45)", transition: "width .2s" }} />
            ))}
          </div>
        </>
      )}
      {video && <LookVideoTile src={video} onOpen={() => setPlaying(true)} label="Play the video of this look" />}
      {playing && video && (
        <div role="dialog" aria-modal="true" aria-label="Video of this look" onClick={() => setPlaying(false)}
          style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,.85)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, display: "flex", flexDirection: "column", gap: 10 }}>
            <button type="button" onClick={() => setPlaying(false)} style={{ alignSelf: "flex-end", background: "rgba(20,20,20,.9)", border: "1px solid #3A3A3E", color: "#F4F1EA", borderRadius: 999, padding: "7px 14px", font: "700 13px var(--font-body), sans-serif", cursor: "pointer" }}>Close</button>
            <video src={video} controls autoPlay playsInline style={{ width: "100%", maxHeight: "78vh", borderRadius: 14, background: "#000" }} />
          </div>
        </div>
      )}
    </div>
  );
}
