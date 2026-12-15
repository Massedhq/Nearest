"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";

/** Remembers which campaign the admin is looking at (Campaign Outreach pages). */
export async function pickCampaign(form: FormData) {
  await requireAdmin();
  const id = String(form.get("c") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(id)) (await cookies()).set("co_c", id, { path: "/admin", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  redirect(String(form.get("back") ?? "/admin/co").startsWith("/admin/co") ? String(form.get("back")) : "/admin/co");
}
