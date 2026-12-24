/**
 * How a Model Call inspiration photo sits on its card (2026-12-23, owner). Default = the whole photo (z 1, centered).
 * x / y move the photo (percent of the frame, −50…50), z zooms in (1…3). Plain data, used by client + server.
 */
export type Fit = { x: number; y: number; z: number };
export const WHOLE: Fit = { x: 0, y: 0, z: 1 };
export const FIT_MAX_ZOOM = 3;

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : d; };

export function cleanFit(v: unknown): Fit {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { x: num(o.x, -50, 50, 0), y: num(o.y, -50, 50, 0), z: num(o.z, 1, FIT_MAX_ZOOM, 1) };
}

/** Keeps only the call's own photos; whole-photo entries are dropped (null when nothing is adjusted). */
export function cleanFits(raw: string, photos: string[]): Record<string, Fit> | null {
  let o: Record<string, unknown> = {};
  try { const p = JSON.parse(raw || "{}"); if (p && typeof p === "object") o = p; } catch { /* ignore */ }
  const out: Record<string, Fit> = {};
  for (const u of photos) { const f = cleanFit(o[u]); if (f.z !== 1 || f.x || f.y) out[u] = f; }
  return Object.keys(out).length ? out : null;
}

export const fitFor = (fits: Record<string, Fit> | null | undefined, url: string): Fit => (fits && fits[url] ? cleanFit(fits[url]) : WHOLE);

/** The frame follows the cover photo's shape — tall photos get a tall card — clamped between 9:16 and 4:3. */
export const frameRatio = (w: number, h: number) => (w > 0 && h > 0 ? Math.min(4 / 3, Math.max(9 / 16, w / h)) : 4 / 5);

/** CSS transform for a photo drawn "contain" inside the frame. */
export const fitTransform = (f: Fit) => `translate(${f.x}%, ${f.y}%) scale(${f.z})`;

/**
 * Keep a moved/zoomed photo inside its frame (2026-12-23, owner: a photo that slid up left an empty blurred gap).
 * imgRatio = photo width/height, frame = frame width/height. The photo is drawn "contain", then scaled by z and moved by
 * x/y (% of the frame); it may only move as far as the zoomed photo is bigger than the frame, so at the whole-photo
 * size (z 1) it can't move at all and never leaves a gap. Unknown ratios → the saved fit unchanged.
 */
export function clampFit(f: Fit, imgRatio: number | null | undefined, frame: number | null | undefined): Fit {
  if (!imgRatio || !frame || imgRatio <= 0 || frame <= 0) return f;
  const cw = imgRatio > frame ? 1 : imgRatio / frame; // contained width, as a share of the frame
  const ch = imgRatio > frame ? frame / imgRatio : 1;
  const mx = Math.max(0, (cw * f.z - 1) / 2) * 100, my = Math.max(0, (ch * f.z - 1) / 2) * 100;
  const c = (v: number, m: number) => Math.round(Math.max(-m, Math.min(m, v)) * 10) / 10;
  return { x: c(f.x, mx), y: c(f.y, my), z: f.z };
}
