"use client";
import { useEffect, useRef, useState } from "react";

/** A finger/mouse signature box. The drawing goes into a hidden input as a small PNG (data URL). */
export function SignaturePad({ name = "signature", onChange, light = false }: { name?: string; onChange?: (has: boolean) => void; light?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const strokes = useRef(0);
  const lines = useRef<{ x: number; y: number }[][]>([]);
  const [value, setValue] = useState("");

  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * ratio; c.height = h * ratio;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = light ? "#141414" : "#ECE8E1";
  }, [light]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d"); if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true;
    const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y);
    lines.current.push([p]);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d"); if (!ctx) return;
    const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke();
    lines.current[lines.current.length - 1]?.push(p);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false; strokes.current += 1;
    const c = ref.current; if (!c) return;
    // Save a copy in black ink on white (prints cleanly, stays small) by redrawing the strokes.
    const sc = 600 / c.clientWidth;
    const out = document.createElement("canvas"); out.width = 600; out.height = Math.round(c.clientHeight * sc);
    const o = out.getContext("2d"); if (!o) return;
    o.fillStyle = "#ffffff"; o.fillRect(0, 0, out.width, out.height);
    o.strokeStyle = "#111111"; o.lineWidth = 2.4 * sc; o.lineCap = "round"; o.lineJoin = "round";
    for (const l of lines.current) { if (!l.length) continue; o.beginPath(); o.moveTo(l[0].x * sc, l[0].y * sc); for (const q of l.slice(1)) o.lineTo(q.x * sc, q.y * sc); if (l.length === 1) o.lineTo(l[0].x * sc + 0.5, l[0].y * sc); o.stroke(); }
    const url = out.toDataURL("image/png");
    setValue(url); onChange?.(true);
  };
  const clear = () => {
    const c = ref.current; const ctx = c?.getContext("2d"); if (!c || !ctx) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.restore();
    strokes.current = 0; lines.current = []; setValue(""); onChange?.(false);
  };

  return (
    <div className="col" style={{ gap: 6 }}>
      <div style={{ position: "relative", height: 140, borderRadius: 14, border: `1px dashed ${light ? "#CFCAC0" : "#3A3A3E"}`, background: light ? "#FAF9F6" : "#0E0E10", overflow: "hidden" }}>
        <canvas ref={ref} aria-label="Signature box — sign with your finger or mouse" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
          style={{ width: "100%", height: "100%", touchAction: "none", display: "block", cursor: "crosshair" }} />
        {!value && <span className="xs" style={{ position: "absolute", left: 14, top: 10, color: "#6E6A63", pointerEvents: "none" }}>Sign here with your finger or mouse</span>}
        <span style={{ position: "absolute", left: 14, right: 14, bottom: 26, borderBottom: `1px solid ${light ? "#CFCAC0" : "#3A3A3E"}`, pointerEvents: "none" }} />
        <button type="button" className="link xs" onClick={clear} style={{ position: "absolute", right: 12, top: 8 }}>Clear</button>
      </div>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
