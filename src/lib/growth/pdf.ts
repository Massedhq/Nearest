import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const KEEP = new Set(["—", "–", "’", "‘", "“", "”", "•", "…"]);
/** Standard PDF fonts only know Western characters: swap or drop anything else. */
export function safe(s: string) {
  return s.replace(/\u2212/g, "-").replace(/[\u2264]/g, "<=").replace(/[\u2265]/g, ">=").replace(/\u00a0/g, " ")
    .split("").filter((ch) => ch.charCodeAt(0) < 256 || KEEP.has(ch)).join("");
}

type Ctx = { doc: PDFDocument; page: PDFPage; font: PDFFont; bold: PDFFont; y: number };
const W = 612, H = 792, M = 56;

function wrap(text: string, font: PDFFont, size: number, max: number) {
  const out: string[] = [];
  for (const para of safe(text).split("\n")) {
    if (!para.trim()) { out.push(""); continue; }
    let line = "";
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}

function write(c: Ctx, text: string, opts: { size?: number; bold?: boolean; gap?: number; color?: [number, number, number] } = {}) {
  const size = opts.size ?? 10.5;
  const f = opts.bold ? c.bold : c.font;
  for (const l of wrap(text, f, size, W - M * 2)) {
    if (c.y < M + 20) { c.page = c.doc.addPage([W, H]); c.y = H - M; }
    if (l) c.page.drawText(l, { x: M, y: c.y, size, font: f, color: rgb(...(opts.color ?? [0.08, 0.08, 0.08])) });
    c.y -= size * 1.45;
  }
  c.y -= opts.gap ?? 4;
}

async function start(title: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(title)); doc.setAuthor("Nearest, LLC"); doc.setCreator("Nearest");
  const c: Ctx = { doc, page: doc.addPage([W, H]), font: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), y: H - M };
  write(c, "NEAREST", { size: 9, bold: true, color: [0.4, 0.4, 0.4], gap: 2 });
  write(c, title, { size: 17, bold: true, gap: 8 });
  return c;
}

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "long", timeStyle: "long" });

/** A signed agreement: the exact text signed, then the signature block and its audit record. */
export async function agreementPdf(a: { title: string; version: string; body: string; printedName: string; signature: string; signedAt: Date; ip: string | null; userAgent: string | null; bodyHash: string; consent: string; partnerNo: string; email: string }) {
  const c = await start(a.title);
  write(c, `Version ${a.version} · Partner ${a.partnerNo}`, { size: 9.5, color: [0.4, 0.4, 0.4], gap: 10 });
  write(c, a.body, { size: 10.5, gap: 14 });
  write(c, "Electronic signature", { size: 12, bold: true, gap: 6 });
  write(c, `Signed by: ${a.printedName}`);
  const m = /^data:image\/png;base64,(.+)$/.exec(a.signature);
  if (m) {
    const img = await c.doc.embedPng(Buffer.from(m[1], "base64"));
    const w = 220, h = (img.height / img.width) * w;
    if (c.y - h < M) { c.page = c.doc.addPage([W, H]); c.y = H - M; }
    c.page.drawImage(img, { x: M, y: c.y - h, width: w, height: h });
    c.y -= h + 8;
  }
  write(c, `Signed: ${when(a.signedAt)}`);
  write(c, `Email on the account: ${a.email}`);
  write(c, `Consent: ${a.consent}`);
  write(c, `Internet address: ${a.ip ?? "not recorded"}`, { size: 9 });
  write(c, `Device: ${a.userAgent ?? "not recorded"}`, { size: 9 });
  write(c, `Fingerprint of the signed text (SHA-256): ${a.bodyHash}`, { size: 9 });
  return c.doc.save();
}

/** A monthly earnings statement. */
export async function statementPdf(s: { partnerName: string; partnerNo: string; month: string; lines: { date: string; ref: string; side: string; status: string; amount: string }[]; totals: [string, string][] }) {
  const c = await start(`Earnings statement — ${s.month}`);
  write(c, `${s.partnerName} · ${s.partnerNo}`, { size: 10, color: [0.35, 0.35, 0.35], gap: 10 });
  for (const [k, v] of s.totals) write(c, `${k}: ${v}`, { bold: true, gap: 1 });
  c.y -= 10;
  const xs = [M, M + 90, M + 190, M + 300, M + 410];
  const row = (cols: string[], bold = false) => {
    if (c.y < M + 20) { c.page = c.doc.addPage([W, H]); c.y = H - M; }
    cols.forEach((t, i) => c.page.drawText(safe(t), { x: xs[i], y: c.y, size: 9.5, font: bold ? c.bold : c.font, color: rgb(0.08, 0.08, 0.08) }));
    c.y -= 14;
  };
  row(["Date", "Booking", "Side", "Status", "Amount"], true);
  for (const l of s.lines) row([l.date, l.ref, l.side, l.status, l.amount]);
  if (!s.lines.length) write(c, "No commission activity this month.", { size: 10 });
  c.y -= 10;
  write(c, "Commissions come from Nearest's booking fee on completed, paid bookings. Customer names are never shown.", { size: 8.5, color: [0.4, 0.4, 0.4] });
  return c.doc.save();
}

/** A signed client consent form (2026-12-31): booking, every answer (Yes answers first), the agreements and the signature record. */
export async function consentPdf(r: { title: string; version: string; client: string; pro: string; service: string; when: string; answers: { q: string; yes: boolean | null; detail: string }[]; agreed: string[]; signer: string; signerName: string; relationship: string | null; signature: string | null; signedAt: Date; ip: string | null; userAgent: string | null }) {
  const c = await start(r.title);
  write(c, `Form version ${r.version}`, { size: 9.5, color: [0.4, 0.4, 0.4], gap: 8 });
  write(c, `Client: ${r.client}\nProfessional: ${r.pro}\nService: ${r.service}\nAppointment: ${r.when}`, { gap: 12 });
  const yes = r.answers.filter((a) => a.yes), no = r.answers.filter((a) => !a.yes);
  write(c, "Answered Yes", { size: 12, bold: true, gap: 4 });
  if (!yes.length) write(c, "None.", { gap: 8 });
  for (const a of yes) { write(c, a.q, { bold: true, gap: 1 }); write(c, `Yes${a.detail ? ` — ${a.detail}` : ""}`, { gap: 6 }); }
  write(c, "Answered No", { size: 12, bold: true, gap: 4 });
  for (const a of no) write(c, `${a.q} — No`, { size: 9.5, gap: 2 });
  c.y -= 8;
  write(c, "Agreed", { size: 12, bold: true, gap: 4 });
  for (const t of r.agreed) write(c, `[x] ${t}`, { size: 9.5, gap: 4 });
  c.y -= 6;
  write(c, "Electronic signature", { size: 12, bold: true, gap: 6 });
  write(c, `Signed by: ${r.signerName}${r.signer === "guardian" ? ` (parent or guardian${r.relationship ? ` — ${r.relationship}` : ""})` : " (client)"}`);
  const m = r.signature ? /^data:image\/png;base64,(.+)$/.exec(r.signature) : null;
  if (m) {
    const img = await c.doc.embedPng(Buffer.from(m[1], "base64"));
    const w = 220, h = (img.height / img.width) * w;
    if (c.y - h < M) { c.page = c.doc.addPage([W, H]); c.y = H - M; }
    c.page.drawImage(img, { x: M, y: c.y - h, width: w, height: h });
    c.y -= h + 8;
  }
  write(c, `Signed: ${when(r.signedAt)}`);
  write(c, `Internet address: ${r.ip ?? "not recorded"}`, { size: 9 });
  write(c, `Device: ${r.userAgent ?? "not recorded"}`, { size: 9 });
  write(c, "Private health information. Shared only with the professional on this booking and Nearest, LLC.", { size: 9, color: [0.4, 0.4, 0.4] });
  return c.doc.save();
}
