import "server-only";
import { createHash } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { db, coBusinesses, coEmployees, coCampaigns, coFollowUps } from "@/db";
import { OUTCOMES, POSITIONS, PLACEMENT, PROMO_ANSWER, PLACE_SPOTS, SCRIPT_SECTIONS, NA, fullAddress } from "./constants";
import { publishedScript, saveCallReport } from "./work";
import { fillSavedAreas } from "./assign";
import { parseCsv } from "./import";
import type { CoViewer } from "./auth";

/**
 * Spreadsheet callers (owner, 2026-12-21): outside calling agents who only work from a spreadsheet. They never sign
 * in. An admin downloads an Excel call sheet of the businesses ALREADY ASSIGNED to that employee in Nearest, the agent
 * fills in the yellow columns, and the admin uploads it back — every filled row becomes a normal call report through
 * saveCallReport (same rules, same follow-ups, confirmations, deliveries and promotions as the caller workspace).
 * The hidden-in-plain-sight "Nearest ID" column ties each row to the record; uploading the same rows twice saves once.
 */

// ── Columns ──
type Col = { key: string; header: string; width: number; fill?: boolean; list?: string[]; note?: string };
const ADDRESS_CHECK: Record<string, string> = { correct: "Correct", needs_update: "Needs updating", different_location: "Different location", closed: "Permanently closed" };
const YES_NO = ["Yes", "No"];
const CALL_RESULTS = Object.entries(OUTCOMES).filter(([k]) => k !== "not_contacted");

const COLS: Col[] = [
  { key: "nid", header: "Nearest ID (do not change)", width: 14 },
  { key: "no", header: "#", width: 5 },
  { key: "bid", header: "Business ID", width: 11 },
  { key: "name", header: "Business name", width: 30 },
  { key: "category", header: "Category", width: 14 },
  { key: "address", header: "Address", width: 38 },
  { key: "city", header: "City", width: 14 },
  { key: "phone", header: "Phone", width: 15 },
  { key: "alt", header: "Other phone", width: 15 },
  { key: "contactOnFile", header: "Contact on file", width: 18 },
  { key: "last", header: "Last result", width: 20 },
  { key: "tries", header: "Times called", width: 8 },
  { key: "due", header: "Call back due", width: 17 },
  // ── filled in by the caller ──
  { key: "date", header: "Date called", width: 13, fill: true, note: "MM/DD/YYYY" },
  { key: "time", header: "Time called (Texas time)", width: 13, fill: true, note: "e.g. 2:30 PM" },
  { key: "outcome", header: "Call result", width: 26, fill: true, list: CALL_RESULTS.map(([, v]) => v) },
  { key: "contactName", header: "Spoke with (name)", width: 18, fill: true },
  { key: "position", header: "Their position", width: 18, fill: true, list: Object.values(POSITIONS) },
  { key: "decisionMaker", header: "Owner / decision-maker name", width: 20, fill: true },
  { key: "email", header: "Email", width: 22, fill: true },
  { key: "altPhone", header: "Best phone to reach them", width: 16, fill: true },
  { key: "bestTime", header: "Best time to reach", width: 16, fill: true },
  { key: "hours", header: "Store hours", width: 18, fill: true },
  { key: "check", header: "Address & phone check", width: 20, fill: true, list: Object.values(ADDRESS_CHECK) },
  { key: "nName", header: "Correct business name", width: 20, fill: true },
  { key: "nStreet", header: "Correct street", width: 22, fill: true },
  { key: "nCity", header: "Correct city", width: 14, fill: true },
  { key: "nZip", header: "Correct ZIP", width: 9, fill: true },
  { key: "nPhone", header: "Correct phone", width: 15, fill: true },
  { key: "placement", header: "Will they host the materials?", width: 22, fill: true, list: Object.values(PLACEMENT) },
  { key: "spot", header: "Where the materials go", width: 16, fill: true, list: Object.values(PLACE_SPOTS) },
  { key: "promo", header: "OK to promote the business?", width: 24, fill: true, list: Object.values(PROMO_ANSWER) },
  { key: "promoBy", header: "Promotion OK given by (name)", width: 20, fill: true },
  { key: "cbDate", header: "Call back date", width: 13, fill: true, note: "MM/DD/YYYY" },
  { key: "cbTime", header: "Call back time (Texas time)", width: 13, fill: true },
  { key: "priority", header: "Call back priority", width: 11, fill: true, list: ["Normal", "High"] },
  { key: "minutes", header: "Minutes on the call", width: 9, fill: true },
  { key: "notes", header: "Notes", width: 40, fill: true },
];
const colLetter = (i: number) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

const tx = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** The Excel call sheet for one employee — every business assigned to them in Nearest, in their list order. */
export async function buildCallSheet(employeeId: string) {
  await fillSavedAreas(employeeId).catch(() => 0); // the sheet always includes everything in their saved areas
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, employeeId) });
  if (!e) return null;
  const camp = e.campaignId ? await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, e.campaignId) }) : null;
  const list = await db.select().from(coBusinesses).where(eq(coBusinesses.assignedTo, e.id)).orderBy(sql`${coBusinesses.assignSeq} asc nulls last`, asc(coBusinesses.name)); // every business assigned to them — same count as Employees → Assigned
  const fus = list.length ? await db.select({ businessId: coFollowUps.businessId, dueAt: coFollowUps.dueAt }).from(coFollowUps).where(eq(coFollowUps.status, "scheduled")) : [];
  const due = new Map<string, Date>();
  for (const f of fus) { const cur = due.get(f.businessId); if (!cur || f.dueAt < cur) due.set(f.businessId, f.dueAt); }
  const script = await publishedScript(e.campaignId);

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Nearest"; wb.created = new Date();

  // The business list is the FIRST tab, so it's what opens (phones show only the first tab until you switch).
  const ws = wb.addWorksheet("Call List", { views: [{ state: "frozen", xSplit: 4, ySplit: 1 }], properties: { tabColor: { argb: "FFE8C24A" } } });
  // ── How to fill it in ──
  const how = wb.addWorksheet("Start here", { properties: { tabColor: { argb: "FF10271D" } } });
  how.getColumn(1).width = 110;
  const line = (t: string, bold = false, size = 11) => { const r = how.addRow([t]); r.font = { bold, size, name: "Calibri" }; r.alignment = { wrapText: true, vertical: "top" }; };
  const title = camp?.name ?? "Campaign Outreach"; line(`${/^nearest/i.test(title) ? "" : "Nearest — "}${title} call sheet`, true, 16);
  line(`For ${e.firstName} ${e.lastName} (${e.employeeNo}) · ${list.length} businesses · made ${tx(new Date())} Texas time`);
  line("");
  line("How to fill this in", true, 13);
  for (const t of [
    "1. Open the \"Call List\" tab. Each row is one business already assigned to you. Call them in order.",
    "2. Fill in the YELLOW columns only. Grey columns are the business's information — don't change them, and never change the Nearest ID column.",
    "3. Use the drop-down lists for Call result, Their position, Address & phone check, Will they host the materials?, Where the materials go, OK to promote the business? and Call back priority.",
    "4. Dates as MM/DD/YYYY. Times in Texas (Central) time, like 2:30 PM.",
    "5. If you didn't reach anyone, choose No answer (or Wrong number) — you don't need a name.",
    "6. If you spoke with someone, add their name and position.",
    "7. Confirmed participant = the owner or an authorized representative said yes AND \"Will they host the materials?\" is \"Yes — approved\".",
    "8. If the address or phone is wrong, choose Needs updating (or Different location) and type the correct details in the Correct … columns. A different location needs at least the street, city and ZIP.",
    "9. Follow-up required = add a call back date and time.",
    "10. Called a business twice? Copy its row to a new row underneath (keep the same Nearest ID) and fill it in for the second call.",
    "11. Leave a row's Call result empty if you didn't call that business yet — it's skipped.",
    "12. Send the finished file back as Excel (.xlsx). Don't rename the column headings.",
  ]) line(t);
  line("");
  line("Talking points", true, 13);
  for (const t of (camp?.talkingPoints?.length ? camp.talkingPoints : [])) line(`• ${t}`);
  if (camp?.instructions) { line(""); line("Campaign instructions", true, 13); line(camp.instructions); }
  line("");
  line("Please keep this list private. Don't share it, post it or call anyone who asks not to be called (choose Do not contact).", true);

  // ── Script ──
  if (script) {
    const s = wb.addWorksheet("Call script", { properties: { tabColor: { argb: "FFD9BD79" } } });
    s.getColumn(1).width = 30; s.getColumn(2).width = 100;
    const h = s.addRow([`${script.title} (version ${script.version})`]); h.font = { bold: true, size: 14 };
    for (const sec of SCRIPT_SECTIONS) {
      const txt = script.sections[sec.key]; if (!txt) continue;
      const r = s.addRow([sec.label, txt]); r.getCell(1).font = { bold: true }; r.alignment = { wrapText: true, vertical: "top" };
    }
  }

  // ── Lists (drop-down values) ──
  const lists = wb.addWorksheet("Lists", { state: "veryHidden" });
  const ranges: Record<string, string> = {};
  COLS.filter((c) => c.list).forEach((c, i) => {
    const L = colLetter(i);
    c.list!.forEach((v, r) => { lists.getCell(`${L}${r + 1}`).value = v; });
    ranges[c.key] = `Lists!$${L}$1:$${L}$${c.list!.length}`;
  });

  // ── Call List ──
  ws.columns = COLS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.height = 34;
  COLS.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.font = { bold: true, color: { argb: c.fill ? "FF1A1A1A" : "FFFFFFFF" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.fill ? "FFF3D36B" : "FF10271D" } };
    cell.alignment = { wrapText: true, vertical: "middle" };
    if (c.note) cell.note = c.note;
  });
  list.forEach((b, i) => {
    const r = ws.addRow({
      nid: b.id, no: i + 1, bid: b.businessId, name: b.name, category: b.category ?? "", address: fullAddress(b), city: b.city ?? "",
      phone: b.phone ?? NA, alt: b.altPhone ?? "", contactOnFile: [b.contactPerson, b.ownerName && b.ownerName !== b.contactPerson ? `Owner: ${b.ownerName}` : ""].filter(Boolean).join(" · "),
      last: b.participation === "confirmed" ? "Confirmed participant" : OUTCOMES[b.lastOutcome] ?? "", tries: b.attempts, due: tx(due.get(b.id) ?? null),
    });
    COLS.forEach((c, ci) => {
      const cell = r.getCell(ci + 1);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.fill ? "FFFFF8D6" : i % 2 ? "FFF2F2EE" : "FFFAFAF7" } };
      cell.alignment = { vertical: "top", wrapText: c.key === "notes" || c.key === "address" };
      if (c.key === "nid") cell.font = { color: { argb: "FF9A9A9A" }, size: 8 };
    });
  });
  // Drop-downs + text formats on enough rows for extra (second-call) rows too.
  const last = Math.max(list.length + 200, 300);
  COLS.forEach((c, ci) => {
    const L = colLetter(ci);
    for (let r = 2; r <= last; r++) {
      const cell = ws.getCell(`${L}${r}`);
      if (c.list) cell.dataValidation = { type: "list", allowBlank: true, formulae: [ranges[c.key]], showErrorMessage: true, errorTitle: "Pick from the list", error: "Choose one of the options in the drop-down." };
      if (["date", "time", "cbDate", "cbTime", "nZip", "nPhone", "altPhone"].includes(c.key)) cell.numFmt = "@";
      if (r > list.length + 1 && c.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFCEB" } };
    }
  });
  ws.autoFilter = { from: "A1", to: `${colLetter(COLS.length - 1)}1` };

  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const fileName = `nearest-call-sheet-${e.employeeNo}-${e.firstName}-${day}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-") + ".xlsx";
  return { buf, fileName, count: list.length, employee: e };
}

// ── Reading a filled-in sheet back ──
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER_KEY = new Map(COLS.map((c) => [norm(c.header), c.key]));
HEADER_KEY.set(norm("Nearest ID"), "nid");
const byLabel = (rec: Record<string, string>) => { const m = new Map<string, string>(); for (const [k, v] of Object.entries(rec)) { m.set(norm(v), k); m.set(norm(k), k); } return m; };
const OUT = byLabel(Object.fromEntries(CALL_RESULTS));
OUT.set(norm("Confirmed"), "confirmed"); OUT.set(norm("Voicemail"), "no_answer"); OUT.set(norm("Left voicemail"), "no_answer");
const POS = byLabel(POSITIONS);
const CHECK = byLabel(ADDRESS_CHECK); CHECK.set(norm("Yes"), "correct");
const PLACE = byLabel(PLACEMENT); PLACE.set(norm("Yes"), "approved"); PLACE.set(norm("No"), "declined"); PLACE.set(norm("Pending"), "pending");
const PROMO = byLabel(PROMO_ANSWER); PROMO.set(norm("Yes"), "granted"); PROMO.set(norm("No"), "declined"); PROMO.set(norm("Pending"), "pending");
const SPOT = byLabel(PLACE_SPOTS);

const pad = (n: number) => String(n).padStart(2, "0");
/** "12/21/2026", "2026-12-21", "12/21/26" or an Excel date → "2026-12-21" (or "" / null when it can't be read). */
export function readDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 86400000)); return readDate(d); }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; if (+m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return null; return `${y}-${pad(+m[1])}-${pad(+m[2])}`; }
  return null;
}
/** "2:30 PM", "2:30pm", "14:30", "2 PM" or an Excel time → "14:30" (or "" / null). */
export function readTime(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "number") { const mins = Math.round((v % 1) * 1440); return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`; }
  const s = String(v).trim().toLowerCase().replace(/\./g, "");
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return null;
  let h = +m[1]; const min = m[2] ? +m[2] : 0;
  if (m[3]) { if (h < 1 || h > 12) return null; if (m[3].startsWith("p") && h !== 12) h += 12; if (m[3].startsWith("a") && h === 12) h = 0; }
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}
const cellText = (v: unknown): unknown => {
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.result !== undefined) return o.result;
    if (o.text !== undefined) return cellText(o.text);
  }
  return v;
};
const str = (v: unknown) => { const t = cellText(v); return t instanceof Date ? "" : String(t ?? "").trim(); };

export type SheetRow = { line: number; values: Record<string, unknown> };

/** Reads the Call List tab of an .xlsx (or a .csv) into rows keyed by column. */
export async function readSheet(fileName: string, buf: Buffer): Promise<{ rows: SheetRow[] } | { error: string }> {
  let grid: unknown[][] = [];
  if (/\.csv$/i.test(fileName)) grid = parseCsv(buf.toString("utf8"));
  else if (/\.xlsx$/i.test(fileName)) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { return { error: "That file couldn't be opened. Save it as Excel (.xlsx) and try again." }; }
    const ws = wb.getWorksheet("Call List") ?? wb.worksheets.find((w) => w.state === "visible" && w.name !== "Start here" && w.name !== "Call script");
    if (!ws) return { error: "The file has no Call List tab." };
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const vals: unknown[] = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => { vals[c - 1] = cellText(cell.value); });
      grid[n - 1] = vals;
    });
    grid = Array.from(grid, (r) => r ?? []);
  } else return { error: "Upload the Excel file (.xlsx). (A .csv saved from the same sheet works too.)" };
  const hi = grid.findIndex((r) => (r ?? []).some((c) => HEADER_KEY.get(norm(str(c))) === "nid"));
  if (hi < 0) return { error: "This isn't a Nearest call sheet — the \"Nearest ID (do not change)\" column is missing." };
  const keys = grid[hi].map((c) => HEADER_KEY.get(norm(str(c))) ?? null);
  const rows: SheetRow[] = [];
  for (let i = hi + 1; i < grid.length; i++) {
    const r = grid[i] ?? []; const values: Record<string, unknown> = {};
    keys.forEach((k, ci) => { if (k) values[k] = r[ci]; });
    if (Object.values(values).some((v) => str(v) !== "")) rows.push({ line: i + 1, values });
  }
  return { rows };
}

export type SheetResult = { saved: number; already: number; notCalled: number; problems: { line: number; name: string; reason: string }[]; reports: string[] };

/** Saves every filled-in row of a call sheet as a call report for this employee. */
export async function importCallSheet(employeeId: string, fileName: string, buf: Buffer): Promise<SheetResult | { error: string }> {
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, employeeId) });
  if (!e) return { error: "Employee not found." };
  const campaign = e.campaignId ? (await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.id, e.campaignId) })) ?? null : null;
  if (!campaign || campaign.status !== "active") return { error: "This employee's campaign isn't active, so call reports can't be saved. Set the campaign to Active first." };
  const read = await readSheet(fileName, buf);
  if ("error" in read) return read;
  const mine = await db.select({ id: coBusinesses.id, bid: coBusinesses.businessId, name: coBusinesses.name }).from(coBusinesses).where(eq(coBusinesses.assignedTo, e.id));
  const byId = new Map(mine.map((b) => [b.id, b])); const byBid = new Map(mine.map((b) => [b.bid.toLowerCase(), b]));
  const viewer: CoViewer = { employee: e, sessionId: "sheet", campaign };
  const out: SheetResult = { saved: 0, already: 0, notCalled: 0, problems: [], reports: [] };

  for (const { line, values: v } of read.rows) {
    const name = str(v.name);
    const nid = str(v.nid).toLowerCase(); const bid = str(v.bid).toLowerCase();
    const outcomeText = str(v.outcome);
    if (!outcomeText) { out.notCalled++; continue; }
    const biz = byId.get(nid) ?? (bid ? byBid.get(bid) : undefined);
    if (!biz) { out.problems.push({ line, name, reason: nid || bid ? "This business isn't assigned to this employee anymore (or the Nearest ID was changed)." : "The Nearest ID is empty — copy the whole row, including the Nearest ID." }); continue; }
    const problem = (reason: string) => out.problems.push({ line, name: biz.name, reason });
    const outcome = OUT.get(norm(outcomeText)); if (!outcome) { problem(`"${outcomeText}" isn't a call result on the list.`); continue; }
    const date = readDate(v.date); const time = readTime(v.time);
    if (date === null) { problem("Date called isn't a date (use MM/DD/YYYY)."); continue; }
    if (time === null) { problem("Time called isn't a time (like 2:30 PM)."); continue; }
    const posText = str(v.position); const position = posText ? POS.get(norm(posText)) : "";
    if (posText && !position) { problem(`"${posText}" isn't a position on the list.`); continue; }
    const checkText = str(v.check); const verify = checkText ? CHECK.get(norm(checkText)) : "not_verified";
    if (!verify) { problem(`"${checkText}" isn't an Address & phone check option.`); continue; }
    const placeText = str(v.placement); const placement = placeText ? PLACE.get(norm(placeText)) : "not_discussed";
    if (!placement) { problem(`"${placeText}" isn't a materials answer on the list.`); continue; }
    const promoText = str(v.promo); const promo = promoText ? PROMO.get(norm(promoText)) : "not_discussed";
    if (!promo) { problem(`"${promoText}" isn't a promotion answer on the list.`); continue; }
    const cbDate = readDate(v.cbDate); const cbTime = readTime(v.cbTime);
    if (cbDate === null) { problem("Call back date isn't a date (use MM/DD/YYYY)."); continue; }
    if (cbTime === null) { problem("Call back time isn't a time (like 2:30 PM)."); continue; }
    if ((cbDate && !cbTime) || (!cbDate && cbTime)) { problem("Add both the call back date and the call back time."); continue; }
    const zip = str(v.nZip); if (zip && !/^\d{5}$/.test(zip)) { problem("Correct ZIP must be 5 digits."); continue; }

    const form = new FormData();
    const set = (k: string, val: string | null | undefined) => { if (val) form.set(k, val); };
    const key = createHash("sha256").update([e.id, biz.id, date, time, outcome, str(v.contactName), str(v.notes), cbDate, cbTime].join("|")).digest("hex").slice(0, 40);
    set("businessId", biz.id); set("clientKey", `sheet-${key}`); set("outcome", outcome); set("verify", verify);
    set("contactName", str(v.contactName)); set("contactPosition", position || ""); set("decisionMaker", str(v.decisionMaker));
    set("contactEmail", str(v.email)); set("altPhone", str(v.altPhone)); set("bestTime", str(v.bestTime)); set("storeHours", str(v.hours));
    const pre = verify === "needs_update" ? "u_" : verify === "different_location" ? "d_" : "";
    if (pre) { set(`${pre}name`, str(v.nName)); set(`${pre}street`, str(v.nStreet)); set(`${pre}city`, str(v.nCity)); set(`${pre}zip`, zip); set(`${pre}phone`, str(v.nPhone)); }
    set("placement", placement); set("promo", promo);
    const spotText = str(v.spot); const spot = spotText ? SPOT.get(norm(spotText)) : "";
    if (spot) set("p_spot", spot); else if (spotText) { set("p_spot", "other"); set("p_otherSpot", spotText); }
    if (placement === "approved" || placement === "pending") { set("p_contactName", str(v.contactName)); set("p_contactPosition", position || ""); }
    if (promo === "granted" || promo === "pending") set("pr_repName", str(v.promoBy) || (promo === "granted" ? str(v.decisionMaker) || str(v.contactName) : ""));
    if (cbDate && cbTime) { form.set("followUp", "yes"); set("cbDate", cbDate); set("cbTime", cbTime); set("fuPriority", /high/i.test(str(v.priority)) ? "high" : "normal"); }
    const mins = str(v.minutes).replace(/[^\d]/g, ""); set("duration", mins);
    set("notes", [str(v.notes), "(Entered from a call sheet)"].filter(Boolean).join(" "));
    if (date) { set("calledDate", date); set("calledTime", time || "12:00"); }

    const res = await saveCallReport(viewer, form, { sheet: true });
    if (res.error) problem(res.error);
    else if (res.ok === "Already saved.") out.already++;
    else { out.saved++; if (res.reportNo) out.reports.push(res.reportNo); }
  }
  return out;
}
