"use server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { employeeBySheetToken } from "@/lib/co/sheet-link";
import { logActivity } from "@/lib/log";
import type { SheetState } from "@/app/admin/co-actions";

/** A spreadsheet caller sends back their filled-in sheet from their private link. Same import as the admin upload. */
export async function uploadMySheet(_p: SheetState, form: FormData): Promise<SheetState> {
  const e = await employeeBySheetToken(String(form.get("token") ?? ""));
  if (!e) return { error: "This call sheet link isn't active. Ask Nearest for a new one." };
  const recent = (await db.execute(sql`select count(*)::int n from activity_log where action = 'co.call_sheet_link_upload' and target_id = ${e.id} and created_at > now() - interval '1 hour'`)).rows[0] as { n: number };
  if (Number(recent?.n ?? 0) >= 20) return { error: "Too many uploads in the last hour. Please try again a little later." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose your filled-in call sheet." };
  if (file.size > 8 * 1024 * 1024) return { error: "That file is too big (8 MB max)." };
  const { importCallSheet } = await import("@/lib/co/sheet");
  const res = await importCallSheet(e.id, file.name, Buffer.from(await file.arrayBuffer()));
  await logActivity({ actorUserId: null, action: "co.call_sheet_link_upload", targetType: "co_employee", targetId: e.id,
    after: "error" in res ? { error: res.error } : { file: file.name.slice(0, 200), saved: res.saved, already: res.already, problems: res.problems.length } });
  if ("error" in res) return { error: res.error };
  return { result: res };
}
