"use server";
import { redirect } from "next/navigation";
import { noteIfAssistant } from "@/lib/assistants";
import { revalidatePath } from "next/cache";
import { and, eq, gt } from "drizzle-orm";
import { db, bookings, messages } from "@/db";
import { requireBooker } from "@/lib/student";
import { requirePro } from "@/lib/pro";
import { getSettings } from "@/lib/settings";
import {
  checkIn, startService, finishService, markNoShow, confirmService, savePhoto, saveReview, finishAndRelease, reportProblem, finishOpen,
} from "@/lib/appointment";
import type { FormState } from "@/components/ActionForm";
import { inboxOnce } from "@/lib/inbox";

type Pos = { lat: number; lng: number; accuracyM: number } | null;
const pos = (f: FormData): Pos => {
  const lat = Number(f.get("lat")), lng = Number(f.get("lng")), acc = Number(f.get("acc"));
  return Number.isFinite(lat) && Number.isFinite(lng) && f.get("lat") ? { lat, lng, accuracyM: Number.isFinite(acc) ? acc : 999 } : null;
};

async function studentBooking(id: string) {
  const { user } = await requireBooker();
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.studentId, user.id)) });
  if (!b) redirect("/bookings");
  return { user, b };
}
async function proBooking(id: string) {
  const { user } = await requirePro({ assistant: true }); // a partner's assistant can run appointments + message clients
  const b = await db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.proId, user.id)) });
  if (!b) redirect("/pro/appointments");
  return { user, b };
}

// ---------- Student ----------
/** Only photos this student uploaded to Nearest's storage are accepted. */
const ownPhoto = (url: unknown, userId: string, folder: string) => {
  const u = String(url ?? "");
  return new RegExp(`^https://[^/]+\\.public\\.blob\\.vercel-storage\\.com/students/${userId}/${folder}/`).test(u) ? u : null;
};

export async function studentCheckIn(_: FormState, form: FormData): Promise<FormState> {
  const { user, b } = await studentBooking(String(form.get("id")));
  const photo = ownPhoto(form.get("checkinPhoto"), user.id, "checkin");
  if (!photo) return { error: "Take your check-in photo first — it's required." };
  const p = pos(form);
  if (!p) return { error: "Turn on Location Services for this site, then try again." };
  const res = await checkIn(b, p, photo);
  revalidatePath(`/bookings/${b.id}`);
  return res;
}

export async function studentReport(_: FormState, form: FormData): Promise<FormState> {
  const { user, b } = await studentBooking(String(form.get("id")));
  const res = await reportProblem(b, user.id, String(form.get("reason") ?? ""), String(form.get("details") ?? "").trim().slice(0, 1000) || null, pos(form));
  return res;
}

export async function finishStep(_: FormState, form: FormData): Promise<FormState> {
  const { b } = await studentBooking(String(form.get("id")));
  if (!finishOpen(b)) return { error: "These steps open when your professional finishes the service." };
  const step = String(form.get("step"));
  if (step === "1") {
    await confirmService(b);
    redirect(`/bookings/${b.id}/finish?step=2`);
  }
  if (step === "2") {
    const okUrl = ownPhoto(form.get("photoUrl"), b.studentId, "results");
    if (!okUrl) return { error: "Take your result photo first — it's required to finish." };
    // More photos + one video (2026-12-14): checked to be this client's own uploads; video length read from the file.
    const { CLIENT_EXTRA_PHOTOS, CLIENT_VIDEOS, REVIEW_VIDEO_SECONDS, clientVideoFolder } = await import("@/lib/review-media");
    let extra: { kind?: string; url?: string }[] = [];
    try { extra = JSON.parse(String(form.get("extra") ?? "[]")); } catch { extra = []; }
    const rid = () => Math.random().toString(36).slice(2, 10);
    const media: { id: string; kind: "image" | "video"; url: string; durationSec?: number }[] = [];
    for (const x of Array.isArray(extra) ? extra : []) {
      if (x?.kind === "image" && media.filter((m) => m.kind === "image").length < CLIENT_EXTRA_PHOTOS) {
        const u = ownPhoto(x.url, b.studentId, "results");
        if (u) media.push({ id: rid(), kind: "image", url: u });
      }
      if (x?.kind === "video" && media.filter((m) => m.kind === "video").length < CLIENT_VIDEOS) {
        const u = String(x.url ?? "");
        if (!new RegExp(`^https://[^/]+\\.public\\.blob\\.vercel-storage\\.com/${clientVideoFolder(b.studentId)}`).test(u)) continue;
        const { videoSeconds } = await import("@/lib/video-length");
        const secs = await videoSeconds(u);
        if (secs === null || secs > REVIEW_VIDEO_SECONDS + 0.5) {
          try { const { del } = await import("@vercel/blob"); await del(u); } catch (e) { console.error(e); }
          return { error: secs === null ? "We couldn't read your video. Try one straight from your phone's camera." : `Your video is ${Math.round(secs)} seconds. Videos can be up to ${REVIEW_VIDEO_SECONDS} seconds — trim it or record a shorter one.` };
        }
        media.push({ id: rid(), kind: "video", url: u, durationSec: Math.round(secs * 10) / 10 });
      }
    }
    const allow = form.get("allow") === "yes";
    await savePhoto(b, okUrl, allow);
    const { withClientMedia, fillServicePhoto } = await import("@/lib/review-share");
    if (allow) {
      // They chose to share: their photos/video go with their review (and the service's gallery) right away.
      const client = [{ id: rid(), kind: "image" as const, url: okUrl }, ...media];
      await db.update(bookings).set({ resultMedia: media, reviewMedia: withClientMedia(b.reviewMedia ?? [], client), reviewMediaConsent: "approved" }).where(eq(bookings.id, b.id));
      await fillServicePhoto(b.id).catch((e) => console.error(e));
    } else {
      await db.update(bookings).set({ resultMedia: media, reviewMedia: (b.reviewMedia ?? []).filter((m) => m.source !== "client") }).where(eq(bookings.id, b.id));
    }
    redirect(`/bookings/${b.id}/finish?step=3`);
  }
  if (step === "3") {
    const rating = Number(form.get("rating"));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Choose 1 to 5 stars." };
    await saveReview(b, rating, String(form.get("body") ?? "").trim().slice(0, 1000) || null);
    redirect(`/bookings/${b.id}/finish?step=4`);
  }
  if (step === "4") {
    try {
      const res = await finishAndRelease(b);
      if (res.error) return { error: res.error };
    } catch (e) {
      console.error(e);
      return { error: "Something went wrong releasing payment. It's still protected — try again in a minute." };
    }
    redirect(`/bookings/${b.id}/finish?step=done`);
  }
  return { error: "Something went wrong." };
}

// ---------- Pro ----------
export async function proStart(form: FormData) {
  const { b } = await proBooking(String(form.get("id")));
  if (!(await (await import("@/lib/consent")).consentDone(b))) redirect(`/pro/appointments/${b.id}?form=needed`);
  await noteIfAssistant("appointment_started");
  await startService(b);
  revalidatePath(`/pro/appointments/${b.id}`);
}
export async function proFinish(form: FormData) {
  const { b } = await proBooking(String(form.get("id")));
  await noteIfAssistant("appointment_finished");
  await finishService(b);
  revalidatePath(`/pro/appointments/${b.id}`);
}
export async function proNoShow(_: FormState, form: FormData): Promise<FormState> {
  const { b } = await proBooking(String(form.get("id")));
  await noteIfAssistant("no_show");
  const res = await markNoShow(b);
  revalidatePath("/pro", "layout");
  return res;
}

// ---------- Messages (either side) ----------
export async function sendMessage(_: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("id"));
  const as = String(form.get("as"));
  const { user, b } = as === "pro" ? await proBooking(id) : await studentBooking(id);
  const body = String(form.get("body") ?? "").trim().slice(0, 1000);
  if (!body) return {};
  const s = await getSettings();
  const closes = new Date(b.endsAt.getTime() + Number(s["appt.messaging_days"]) * 86400000);
  if (!["confirmed", "completed", "no_show"].includes(b.status) || Date.now() > closes.getTime()) return { error: "This conversation is closed." };
  await db.insert(messages).values({ bookingId: b.id, senderId: user.id, body });
  if (as === "pro") await noteIfAssistant("message_sent");
  const toStudent = as === "pro";
  await inboxOnce(toStudent ? b.studentId : b.proId, b.id, {
    kind: "message", title: toStudent ? "New message from your professional" : `New message from ${user.firstName ?? "your client"}`,
    body: body.slice(0, 120), href: toStudent ? `/bookings/${b.id}/messages` : `/pro/appointments/${b.id}/messages`,
  });
  return { ok: "sent" };
}

export async function latestMessageAt(bookingId: string) {
  const row = await db.query.messages.findFirst({ where: and(eq(messages.bookingId, bookingId), gt(messages.createdAt, new Date(0))), orderBy: (m, { desc }) => [desc(m.createdAt)] });
  return row?.createdAt ?? null;
}
