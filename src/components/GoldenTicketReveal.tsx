"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { revealGoldenTicket } from "@/app/golden-ticket-actions";

/**
 * Full-screen Golden Ticket celebration (2026-12-15, owner — realistic look approved from the mockup): shown once, the
 * first time a student opens the app after a Golden Card is claimed on their account. Deep emerald with a soft spotlight,
 * the REAL GRANTED Gold Edition card (public/live/golden-ticket-card.webp, cut from the owner's card photo) with a slow
 * light sweep, and metallic gold foil flakes that tumble and catch the light. Most flakes fall BEHIND the words and card
 * (canvas "back"); a few drift in front (canvas "front"). See my cards / Close mark it seen.
 */
type Flake = { front: boolean; x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vrot: number; ph: number; vph: number; sw: number; c: number[]; life: number; decay: number };
type Glint = { x: number; y: number; r: number; t: number; d: number };
type Flash = { x: number; y: number; a: number };
const PAL = [[138, 104, 36], [184, 150, 62], [217, 189, 121], [236, 214, 150], [201, 160, 72]];

export function GoldenTicketReveal({ id, value }: { id: string; value: string }) {
  const [open, setOpen] = useState(true);
  const [on, setOn] = useState(false);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const router = useRouter();

  useEffect(() => {
    const cb = back.current, cf = front.current; if (!cb || !cf) return;
    const c0 = cb.getContext("2d"), c1 = cf.getContext("2d"); if (!c0 || !c1) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1, raf = 0, parts: Flake[] = [], glints: Glint[] = [], flash: Flash[] = [];
    const t0 = performance.now();
    const fit = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = cb.width = cf.width = window.innerWidth * dpr; H = cb.height = cf.height = window.innerHeight * dpr; };
    const flake = (x: number, y: number, a: number, s: number): Flake => ({ front: Math.random() < 0.14, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, w: (4 + Math.random() * 5) * dpr, h: (6 + Math.random() * 9) * dpr, rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 0.12, ph: Math.random() * 6.28, vph: 0.08 + Math.random() * 0.18, sw: Math.random() * 6.28, c: PAL[(Math.random() * PAL.length) | 0], life: 1, decay: 0.0012 + Math.random() * 0.0018 });
    const burst = (fx: number, fy: number, n: number) => {
      const x = W * fx, y = H * fy;
      for (let i = 0; i < n; i++) parts.push(flake(x, y, Math.random() * 6.283, (2 + Math.random() * 9) * dpr));
      for (let i = 0; i < 6; i++) glints.push({ x: x + (Math.random() - 0.5) * 160 * dpr, y: y + (Math.random() - 0.5) * 120 * dpr, r: (1 + Math.random() * 2.4) * dpr, t: Math.random() * 40, d: 60 + Math.random() * 80 });
      flash.push({ x, y, a: 0.5 });
    };
    const rain = () => { const p = flake(Math.random() * W, -20 * dpr, Math.PI / 2, (0.5 + Math.random()) * dpr); p.decay *= 0.6; parts.push(p); };
    const draw = () => {
      c0.clearRect(0, 0, W, H); c1.clearRect(0, 0, W, H);
      for (const f of flash) { const g = c0.createRadialGradient(f.x, f.y, 0, f.x, f.y, 180 * dpr); g.addColorStop(0, `rgba(255,236,180,${f.a})`); g.addColorStop(1, "rgba(255,236,180,0)"); c0.fillStyle = g; c0.fillRect(f.x - 200 * dpr, f.y - 200 * dpr, 400 * dpr, 400 * dpr); f.a *= 0.9; }
      flash = flash.filter((f) => f.a > 0.01);
      for (const p of parts) {
        p.vx *= 0.965; p.vy = p.vy * 0.965 + 0.045 * dpr; p.sw += 0.03; p.x += p.vx + Math.sin(p.sw) * 0.35 * dpr; p.y += p.vy; p.rot += p.vrot; p.ph += p.vph; p.life -= p.decay;
        const k = Math.cos(p.ph), lit = Math.abs(Math.sin(p.ph + 0.8)); const [r, g, b] = p.c;
        const R = Math.min(255, r + (255 - r) * lit * 0.75), G = Math.min(255, g + (248 - g) * lit * 0.7), B = Math.min(255, b + (210 - b) * lit * 0.6);
        const ctx = p.front ? c1 : c0;
        ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6)) * (p.front ? 0.85 : 1); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.max(0.08, Math.abs(k)));
        const gr = ctx.createLinearGradient(-p.w / 2, -p.h / 2, p.w / 2, p.h / 2);
        gr.addColorStop(0, `rgb(${(R * 0.78) | 0},${(G * 0.74) | 0},${(B * 0.6) | 0})`); gr.addColorStop(0.5, `rgb(${R | 0},${G | 0},${B | 0})`); gr.addColorStop(1, `rgb(${(R * 0.7) | 0},${(G * 0.66) | 0},${(B * 0.5) | 0})`);
        ctx.fillStyle = gr; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      parts = parts.filter((p) => p.life > 0 && p.y < H + 40 * dpr);
      for (const s of glints) {
        s.t++; const a = Math.sin((Math.PI * s.t) / s.d); if (a <= 0) continue; const R = s.r * (2 + a * 3);
        const g = c0.createRadialGradient(s.x, s.y, 0, s.x, s.y, R * 3); g.addColorStop(0, `rgba(255,250,230,${a})`); g.addColorStop(0.25, `rgba(255,225,150,${a * 0.5})`); g.addColorStop(1, "rgba(255,215,120,0)");
        c0.fillStyle = g; c0.beginPath(); c0.arc(s.x, s.y, R * 3, 0, 6.283); c0.fill();
        c0.strokeStyle = `rgba(255,248,225,${a * 0.8})`; c0.lineWidth = dpr * 0.8; c0.beginPath(); c0.moveTo(s.x - R * 2.2, s.y); c0.lineTo(s.x + R * 2.2, s.y); c0.moveTo(s.x, s.y - R * 2.2); c0.lineTo(s.x, s.y + R * 2.2); c0.stroke();
      }
      glints = glints.filter((s) => s.t < s.d);
      const early = performance.now() - t0 < 9000;
      if (early && !calm && Math.random() < 0.18) rain();
      raf = parts.length || glints.length || flash.length || early ? requestAnimationFrame(draw) : 0;
    };
    fit(); window.addEventListener("resize", fit);
    const shots: [number, number][] = calm ? [[0.5, 0.3]] : [[0.5, 0.24], [0.18, 0.18], [0.82, 0.2], [0.25, 0.55], [0.75, 0.52], [0.5, 0.12]];
    const timers = shots.map((s, i) => window.setTimeout(() => burst(s[0], s[1], calm ? 25 : 60), 250 + i * 340));
    const t = window.setTimeout(() => setOn(true), 60);
    raf = requestAnimationFrame(draw);
    return () => { timers.forEach(clearTimeout); clearTimeout(t); window.removeEventListener("resize", fit); cancelAnimationFrame(raf); };
  }, []);

  if (!open) return null;
  const done = async (go: boolean) => { setOpen(false); await revealGoldenTicket(id); if (go) router.push("/cards"); else router.refresh(); };
  const rise = (delay: number): React.CSSProperties => ({ opacity: on ? 1 : 0, transform: on ? "none" : "translateY(14px)", transition: `opacity 1.1s cubic-bezier(.2,.7,.2,1) ${delay}s, transform 1.1s cubic-bezier(.2,.7,.2,1) ${delay}s` });
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="gt-title" className="gtr">
      <style>{`
        .gtr{position:fixed;inset:0;z-index:1000;color:#F5F3ED;overflow-y:auto;background:radial-gradient(120% 70% at 50% 34%,#24513b 0%,#15382a 38%,#0b1f17 72%,#06120d 100%)}
        .gtr:after{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(130% 90% at 50% 40%,transparent 55%,rgba(0,0,0,.55) 100%)}
        .gtr canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none}
        .gtr-gold{background:linear-gradient(100deg,#9c7a33 0%,#e9d08f 28%,#fff4cf 46%,#d9b765 62%,#a88238 100%);-webkit-background-clip:text;background-clip:text;color:transparent;background-size:200% 100%;animation:gtrSheen 6s ease-in-out infinite}
        @keyframes gtrSheen{0%,100%{background-position:0% 0}50%{background-position:100% 0}}
        .gtr-card{position:relative;width:min(300px,78vw);aspect-ratio:1000/630;border-radius:14px;box-shadow:0 2px 3px rgba(0,0,0,.35),0 14px 28px rgba(0,0,0,.45),0 40px 70px rgba(0,0,0,.45);animation:gtrFloat 7s ease-in-out infinite}
        @keyframes gtrFloat{0%,100%{transform:rotateX(8deg) rotateY(-10deg) rotateZ(-3deg) translateY(0)}50%{transform:rotateX(5deg) rotateY(-4deg) rotateZ(-2deg) translateY(-6px)}}
        .gtr-shine{position:absolute;inset:0;border-radius:14px;overflow:hidden;mix-blend-mode:screen;pointer-events:none}
        .gtr-shine:before{content:"";position:absolute;top:-40%;left:-60%;width:45%;height:180%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,246,214,.55),transparent);animation:gtrSweep 4.5s cubic-bezier(.4,0,.2,1) 1.2s infinite}
        @keyframes gtrSweep{0%{left:-60%}55%,100%{left:130%}}
        .gtr-edge{position:absolute;inset:0;border-radius:14px;box-shadow:inset 0 1px 0 rgba(255,250,225,.6),inset 0 -1px 0 rgba(90,60,10,.5);pointer-events:none}
        .gtr-btn{width:100%;border:0;border-radius:12px;padding:15px 18px;font-weight:700;font-size:15px;letter-spacing:.02em;color:#2d2208;cursor:pointer;background:linear-gradient(180deg,#f2dfa6 0%,#d9bd79 48%,#b8963e 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 6px 16px rgba(0,0,0,.35)}
        @media (prefers-reduced-motion: reduce){.gtr-gold,.gtr-card,.gtr-shine:before{animation:none}}
      `}</style>
      <canvas ref={back} aria-hidden="true" style={{ zIndex: 1 }} />
      <div style={{ position: "relative", zIndex: 2, minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: "30px 26px" }}>
        <div style={{ maxWidth: 380, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 18, textAlign: "center" }}>
          <div style={{ ...rise(0.2), fontSize: 11, letterSpacing: ".42em", paddingLeft: ".42em", color: "#d8c08a" }}>CONGRATULATIONS</div>
          <h1 id="gt-title" style={{ ...rise(0.45), margin: 0, fontFamily: "var(--font-display), Georgia, serif", fontWeight: 500, fontSize: 40, lineHeight: 1.08, letterSpacing: "-.01em" }}>You have the<br /><span className="gtr-gold">Golden Ticket</span></h1>
          <div style={{ ...rise(0.7), perspective: 1200, margin: "6px 0 4px" }}>
            <div className="gtr-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/live/golden-ticket-card.webp" alt="GRANTED Gold Edition card" style={{ display: "block", width: "100%", height: "100%", borderRadius: 14 }} />
              <div className="gtr-shine" /><div className="gtr-edge" />
            </div>
          </div>
          <div style={{ ...rise(1), width: "100%", border: "1px solid rgba(217,189,121,.45)", borderRadius: 12, padding: "12px 16px", background: "rgba(0,0,0,.18)" }}>
            <small style={{ display: "block", fontSize: 10, letterSpacing: ".28em", color: "#b9a273", marginBottom: 4 }}>YOUR REWARD</small>
            <b style={{ fontWeight: 600, fontSize: 16, color: "#f3e7c4" }}>{value}</b>
          </div>
          <p style={{ ...rise(1.15), margin: 0, fontSize: 14, lineHeight: 1.6, color: "#c9d6cd" }}>Your Golden Ticket reward is on your account. Choose it at checkout.</p>
          <button type="button" className="gtr-btn" style={rise(1.3)} onClick={() => done(true)}>See my cards</button>
          <button type="button" onClick={() => done(false)} style={{ ...rise(1.4), border: 0, background: "none", color: "#c9d6cd", fontSize: 14, fontWeight: 500, textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" }}>Close</button>
        </div>
      </div>
      <canvas ref={front} aria-hidden="true" style={{ zIndex: 3 }} />
    </div>
  );
}
