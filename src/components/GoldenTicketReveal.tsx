"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { revealGoldenTicket } from "@/app/golden-ticket-actions";

const GOLD = ["#D9BD79", "#F3DE9A", "#B8963E", "#FFF4CC", "#E9C96B"];
type P = { x: number; y: number; vx: number; vy: number; w: number; h: number; r: number; vr: number; c: string; life: number; dot: boolean };

/**
 * Full-screen Golden Ticket celebration (2026-12-15, owner): shown once, the first time a student opens the app after a
 * Golden Card is claimed on their account. Gold confetti bursts like fireworks; See my cards / Close mark it seen.
 */
export function GoldenTicketReveal({ id, value }: { id: string; value: string }) {
  const [open, setOpen] = useState(true);
  const [shown, setShown] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const parts = useRef<P[]>([]);
  const raf = useRef<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = () => { cv.width = window.innerWidth * dpr; cv.height = window.innerHeight * dpr; };
    fit(); window.addEventListener("resize", fit);
    const tick = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts.current = parts.current.filter((p) => p.life > 0);
      for (const p of parts.current) {
        p.vy += 0.18 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life--;
        ctx.save(); ctx.globalAlpha = Math.min(1, p.life / 40); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        if (p.dot) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      raf.current = parts.current.length ? requestAnimationFrame(tick) : null;
    };
    const burst = (fx: number, fy: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = (4 + Math.random() * 9) * dpr;
        parts.current.push({ x: cv.width * fx, y: cv.height * fy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4 * dpr, w: (4 + Math.random() * 6) * dpr, h: (8 + Math.random() * 10) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: GOLD[i % GOLD.length], life: 140 + Math.random() * 80, dot: Math.random() < 0.3 });
      }
      if (!raf.current) raf.current = requestAnimationFrame(tick);
    };
    const shots: [number, number][] = calm ? [[0.5, 0.3]] : [[0.5, 0.35], [0.2, 0.25], [0.8, 0.25], [0.3, 0.55], [0.7, 0.55], [0.5, 0.2], [0.15, 0.45], [0.85, 0.45]];
    const timers = shots.map((s, i) => window.setTimeout(() => burst(s[0], s[1], calm ? 40 : 110), 150 + i * 260));
    const t = window.setTimeout(() => setShown(true), 60);
    return () => { timers.forEach(clearTimeout); clearTimeout(t); window.removeEventListener("resize", fit); if (raf.current) cancelAnimationFrame(raf.current); };
  }, []);

  if (!open) return null;
  const done = async (go: boolean) => { setOpen(false); await revealGoldenTicket(id); if (go) router.push("/cards"); else router.refresh(); };
  const pop = { transform: shown ? "scale(1)" : "scale(.6)", opacity: shown ? 1 : 0, transition: "transform .5s cubic-bezier(.2,1.4,.4,1), opacity .3s" };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="gt-title" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#10271D", color: "#F5F3ED", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, overflowY: "auto" }}>
      <canvas ref={canvas} aria-hidden="true" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 1 }} />
      <div style={{ position: "relative", zIndex: 2, maxWidth: 380, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center" }}>
        <div style={{ ...pop, fontSize: 13, letterSpacing: ".22em", color: "#D9BD79" }}>CONGRATULATIONS</div>
        <h1 id="gt-title" style={{ ...pop, margin: 0, fontFamily: "var(--font-display), Georgia, serif", fontSize: 34, lineHeight: 1.15, fontWeight: 500 }}>You have the<br /><span style={{ color: "#D9BD79" }}>Golden Ticket</span></h1>
        <div style={{ ...pop, width: 260, height: 156, borderRadius: 16, background: "#D9BD79", color: "#3A2E0E", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 16, textAlign: "left", boxSizing: "border-box" }}>
          <span style={{ fontSize: 11, letterSpacing: ".16em" }}>NEAREST GRANTED · GOLDEN TICKET</span>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{value}</span>
        </div>
        <p style={{ ...pop, margin: 0, fontSize: 15, lineHeight: 1.6, color: "#CFE0D5" }}>Your Golden Ticket reward is on your account. Choose it at checkout.</p>
        <button type="button" onClick={() => done(true)} style={{ ...pop, width: "100%", border: 0, borderRadius: 12, padding: "14px 18px", background: "#D9BD79", color: "#3A2E0E", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>See my cards</button>
        <button type="button" onClick={() => done(false)} style={{ ...pop, border: 0, background: "transparent", color: "#CFE0D5", fontSize: 14, textDecoration: "underline", cursor: "pointer" }}>Close</button>
      </div>
    </div>
  );
}
