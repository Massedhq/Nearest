import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, coBusinesses, coImports, coEmployees } from "@/db";
import { IMPORT_FIELDS, normPhone, prettyPhone } from "./constants";

/** CSV → rows of text (quotes, commas and line breaks inside quotes, BOM). Everything stays text — ZIPs keep their zeros. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
  return rows;
}

export function guessMapping(headers: string[]) {
  const m: Record<string, number> = {};
  for (const f of IMPORT_FIELDS) {
    const i = headers.findIndex((h) => f.match.test(h.trim()));
    if (i >= 0 && !Object.values(m).includes(i)) m[f.key] = i;
  }
  return m;
}

const clean = (v: string | undefined) => { const t = String(v ?? "").trim(); return t && !/^[—–-]+$/.test(t) && !/^(n\/?a|none|null)$/i.test(t) ? t : ""; };
const keyPart = (v: string) => v.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
export const dedupeKey = (name: string, street: string, city: string) => `${keyPart(name)}|${keyPart(street || city)}`;

export type PreviewRow = {
  line: number; data: Record<string, string>; phoneNorm: string; problems: string[];
  verdict: "ok" | "duplicate" | "invalid"; key: string;
};

/** Checks every row against the mapping, the file itself and what's already in the campaign. Nothing is saved. */
export async function analyze(campaignId: string, rows: string[][], mapping: Record<string, number>) {
  const existing = await db.select({ key: coBusinesses.dedupeKey, bid: coBusinesses.businessId }).from(coBusinesses).where(eq(coBusinesses.campaignId, campaignId));
  const keys = new Set(existing.map((e) => e.key)); const bids = new Set(existing.map((e) => e.bid));
  const out: PreviewRow[] = [];
  rows.forEach((r, idx) => {
    const data: Record<string, string> = {};
    for (const f of IMPORT_FIELDS) { const i = mapping[f.key]; if (i !== undefined && i >= 0) data[f.key] = clean(r[i]); }
    const problems: string[] = [];
    let zip = data.zip ?? ""; const z = zip.match(/^(\d{4,5})(-\d{4})?$/);
    if (z && z[1].length === 4) { zip = `0${z[1]}`; problems.push("ZIP was missing a leading zero"); }
    if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) problems.push("ZIP doesn't look right");
    data.zip = zip;
    const phoneNorm = normPhone(data.phone);
    if (data.phone && !phoneNorm) problems.push("Telephone number isn't a 10-digit number");
    if (phoneNorm) data.phone = prettyPhone(phoneNorm);
    if (!data.phone) problems.push("No telephone number");
    if (!data.street) problems.push("No street address");
    else if (!/^\d/.test(data.street)) problems.push("Street address has no street number");
    if (!data.city) problems.push("No city");
    const key = dedupeKey(data.name ?? "", data.street ?? "", data.city ?? "");
    let verdict: PreviewRow["verdict"] = "ok";
    if (!data.name) { verdict = "invalid"; problems.unshift("No business name"); }
    else if (!data.phone && !data.street && !data.city) { verdict = "invalid"; problems.unshift("No telephone number, street or city"); }
    else if (keys.has(key) || (data.businessId && bids.has(data.businessId))) { verdict = "duplicate"; problems.unshift("Already in this campaign or earlier in the file"); }
    if (verdict === "ok") { keys.add(key); if (data.businessId) bids.add(data.businessId); }
    out.push({ line: idx + 2, data, phoneNorm, problems, verdict, key });
  });
  const summary = {
    total: out.length,
    imported: out.filter((r) => r.verdict === "ok").length,
    duplicates: out.filter((r) => r.verdict === "duplicate").length,
    invalid: out.filter((r) => r.verdict === "invalid").length,
    missingPhone: out.filter((r) => !r.data.phone).length,
    missingAddress: out.filter((r) => !r.data.street).length,
    skipped: out.filter((r) => r.verdict !== "ok").length,
    available: out.filter((r) => r.verdict === "ok" && r.data.phone && !/confirm/i.test(r.data.participation ?? "")).length,
  };
  return { rows: out, summary };
}

const participationOf = (v: string | undefined) => {
  const s = (v ?? "").toLowerCase();
  if (/confirm|yes|participat/.test(s)) return "confirmed";
  if (/interest/.test(s)) return "interested";
  if (/declin|^no$|not interested/.test(s)) return "declined";
  return "none";
};

/** Saves the "ok" rows of a previewed import. Existing businesses are never changed. */
export async function commitImport(importId: string, adminId: string | null) {
  const imp = await db.query.coImports.findFirst({ where: eq(coImports.id, importId) });
  if (!imp || imp.status !== "preview") return { error: "This import was already finished or cancelled." };
  const { rows, summary } = await analyze(imp.campaignId, imp.rows, imp.mapping);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(coBusinesses).where(eq(coBusinesses.campaignId, imp.campaignId));
  const emps = await db.select({ id: coEmployees.id, no: coEmployees.employeeNo, first: coEmployees.firstName, last: coEmployees.lastName }).from(coEmployees);
  const findEmp = (v?: string) => { const s = (v ?? "").trim().toLowerCase(); if (!s) return null; return emps.find((e) => e.no.toLowerCase() === s || `${e.first} ${e.last}`.toLowerCase() === s)?.id ?? null; };
  let seq = n; let inserted = 0;
  const ok = rows.filter((r) => r.verdict === "ok");
  for (let i = 0; i < ok.length; i += 100) {
    const chunk = ok.slice(i, i + 100).map((r) => {
      const d = r.data; const emp = findEmp(d.assignedEmployee);
      const original: Record<string, string> = {};
      imp.headers.forEach((h, hi) => { original[h] = (imp.rows[r.line - 2] ?? [])[hi] ?? ""; });
      return {
        campaignId: imp.campaignId, importId: imp.id, businessId: d.businessId || `NB-${String(++seq).padStart(4, "0")}`,
        name: d.name, category: d.category || null, street: d.street || null, suite: d.suite || null, city: d.city || null,
        state: d.state || null, zip: d.zip || null, county: d.county || null, phone: d.phone || null, phoneNorm: r.phoneNorm || null,
        altPhone: d.altPhone ? prettyPhone(normPhone(d.altPhone) || d.altPhone) : null, ownerName: d.ownerName || null, contactPerson: d.contactPerson || null,
        email: d.email || null, website: d.website || null, instagram: d.instagram || null, facebook: d.facebook || null, notes: d.notes || null,
        original, dedupeKey: r.key, participation: participationOf(d.participation),
        ...(emp ? { assignedTo: emp, assignedAt: new Date(), assignSeq: seq } : {}),
      };
    });
    const res = await db.insert(coBusinesses).values(chunk).onConflictDoNothing().returning({ id: coBusinesses.id });
    inserted += res.length;
  }
  const errors = rows.filter((r) => r.verdict !== "ok" || r.problems.length).map((r) => ({ row: r.line, name: r.data.name, reason: `${r.verdict === "ok" ? "Imported — " : r.verdict === "duplicate" ? "Skipped (duplicate) — " : "Skipped (invalid) — "}${r.problems.join("; ")}` }));
  const final = { ...summary, imported: inserted, skipped: summary.total - inserted };
  await db.update(coImports).set({ status: "imported", summary: final, errors, importedAt: new Date() }).where(and(eq(coImports.id, imp.id), eq(coImports.status, "preview")));
  const { logActivity } = await import("@/lib/log");
  await logActivity({ actorUserId: adminId, action: "co.import", targetType: "co_import", targetId: imp.id, after: final });
  return { ok: final };
}
