import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, coEmployees } from "@/db";
import { encryptCode, decryptCode } from "./auth";

/**
 * Spreadsheet callers' private link (owner, 2026-12-21: "it should automatically update when assigned"). The link
 * never changes; every open builds the sheet from the employee's CURRENT assignments, so new businesses show up
 * the moment they're assigned. Works only while the employee is active. A new link stops the old one.
 */
export const SHEET_PATH = "/campaign-outreach/sheet/";
const hash = (t: string) => createHash("sha256").update(`co-sheet:${t}`).digest("hex");

export async function sheetLinkFor(employeeId: string): Promise<string> {
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.id, employeeId) });
  if (!e) throw new Error("Employee not found.");
  const old = e.sheetLinkEnc ? decryptCode(e.sheetLinkEnc) : null;
  if (old && e.sheetTokenHash === hash(old)) return old;
  return newSheetLink(employeeId);
}

export async function newSheetLink(employeeId: string): Promise<string> {
  const token = randomBytes(16).toString("hex");
  await db.update(coEmployees).set({ sheetTokenHash: hash(token), sheetLinkEnc: encryptCode(token) }).where(eq(coEmployees.id, employeeId));
  return token;
}

/** The employee behind a link — only an active one. */
export async function employeeBySheetToken(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const e = await db.query.coEmployees.findFirst({ where: eq(coEmployees.sheetTokenHash, hash(token)) });
  return e && e.status === "active" ? e : null;
}
