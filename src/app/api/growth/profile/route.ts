import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db, users, growthPartners, growthInvites } from "@/db";
import { getViewer, clerkContact } from "@/lib/viewer";
import { ensureGrowth, getRules, capacityFor, stateRow, partnerForUser, normEmail, normPhone, ageOf, notifyPartner } from "@/lib/growth/core";
import { applyContext } from "@/lib/growth/attribution";
import { storeEvidence, sniffImage, deleteEvidence } from "@/lib/campaign-storage";
import { logActivity } from "@/lib/log";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const clean = (v: FormDataEntryValue | null, max = 80) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const handle = (v: FormDataEntryValue | null) => clean(v, 120).replace(/^https?:\/\/(www\.)?/i, "");

/**
 * POST (multipart): create the signed-in person's Growth Partner account, or (mode=photo) replace their photo.
 * Needs a valid invitation (owner link or an active partner's invite link). Photo sniffed and stored PRIVATE.
 */
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return bad("Sign in first.", 401);
  await ensureGrowth();
  const form = await req.formData();
  const file = form.get("photo");
  let photo: { buf: Buffer; mime: string } | null = null;
  if (file && typeof file !== "string") {
    if (file.size > 6 * 1024 * 1024) return bad("That photo is too large. Try a smaller one.");
    const buf = Buffer.from(await file.arrayBuffer());
    const mime = sniffImage(buf);
    if (!mime) return bad("The photo must be a JPEG, PNG or WebP image.");
    photo = { buf, mime };
  }

  // Replace the photo on an existing partner account.
  if (form.get("mode") === "photo") {
    const p = await partnerForUser(viewer.user?.id);
    if (!p || !photo) return bad("Choose a photo.");
    const stored = await storeEvidence(`growth/${p.userId}/photo.jpg`, photo.buf, photo.mime);
    if (p.photoUrl) await deleteEvidence(p.photoUrl);
    await db.update(growthPartners).set({ photoUrl: stored.url, photoAccess: stored.access, updatedAt: new Date() }).where(eq(growthPartners.id, p.id));
    return NextResponse.json({ ok: true });
  }

  if (clean(form.get("company"))) return bad("Something went wrong."); // honeypot
  if (viewer.user && (await partnerForUser(viewer.user.id))) return bad("You already have a partner account.");
  const rules = await getRules();
  if (!rules.enrollmentOpen) return bad("Enrollment is closed right now.");
  const ctx = await applyContext();
  if (!ctx.invite && !ctx.by) return bad("Growth Partners join by invitation. Open your invitation link first.");
  const c = await clerkContact();
  if (!c?.email || !c.emailVerifiedAt) return bad("Verify your email first.");
  const email = normEmail(c.email);
  if (ctx.invite?.email && normEmail(ctx.invite.email) !== email) return bad("This invitation was sent to a different email address.");

  const first = clean(form.get("first"), 60), last = clean(form.get("last"), 60), display = clean(form.get("display"), 40);
  const phone = clean(form.get("phone"), 30), dob = clean(form.get("dob"), 10), city = clean(form.get("city"), 60);
  const state = clean(form.get("state"), 2).toUpperCase(), zip = clean(form.get("zip"), 5), focus = clean(form.get("focus"), 10);
  if (first.length < 1 || last.length < 1) return bad("Enter your legal first and last name.");
  if (display.length < 2) return bad("Enter a display name.");
  if (normPhone(phone).length !== 10) return bad("Enter a 10-digit U.S. mobile number.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || ageOf(dob) < 18 || ageOf(dob) > 110) return bad("Growth Partners must be 18 or older. Check your date of birth.");
  if (city.length < 2) return bad("Enter your city.");
  if (!/^[A-Z]{2}$/.test(state)) return bad("Choose your state.");
  if (!/^\d{5}$/.test(zip)) return bad("Enter a 5-digit ZIP code.");
  if (!["pro", "customer", "both"].includes(focus)) return bad("Choose who you'll bring to Nearest.");
  if (!photo) return bad("Add a photo of yourself. It stays private.");
  const website = clean(form.get("website"), 200);
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website)) return bad("The website must start with https://");

  // One account per person: email, phone and login are each unique.
  const ph = normPhone(phone);
  const dupe = await db.query.growthPartners.findFirst({ where: sql`${growthPartners.emailNorm} = ${email} or ${growthPartners.phoneNorm} = ${ph}` });
  if (dupe) return bad("There's already a Growth Partner account with this email or phone number. Use Partner Login.");
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null;
  if (ip) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(growthPartners).where(and(eq(growthPartners.ip, ip), gt(growthPartners.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= 5) return bad("Too many accounts from this connection. Try again later.", 429);
  }

  // Use the invitation (atomic, so a single-use link can't make two accounts).
  if (ctx.invite) {
    const [used] = await db.update(growthInvites).set({ uses: sql`${growthInvites.uses} + 1` })
      .where(and(eq(growthInvites.id, ctx.invite.id), eq(growthInvites.status, "active"), lt(growthInvites.uses, growthInvites.maxUses), gt(growthInvites.expiresAt, new Date()))).returning();
    if (!used) return bad("This invitation was just used or expired. Ask for a new one.");
  }

  let user = viewer.user;
  if (!user) {
    [user] = await db.insert(users).values({
      clerkUserId: viewer.clerkUserId, accountType: "staff", firstName: first, lastName: last, dateOfBirth: dob,
      email, emailVerifiedAt: c.emailVerifiedAt, phone,
    }).onConflictDoNothing().returning();
    user = user ?? (await db.query.users.findFirst({ where: eq(users.clerkUserId, viewer.clerkUserId) }))!;
  }
  const cap = await capacityFor(state);
  const st = await stateRow(state);
  const status = st?.open && cap.left > 0 ? "pending" : "waitlisted";
  const stored = await storeEvidence(`growth/${user.id}/photo.jpg`, photo.buf, photo.mime);
  const socials: Record<string, string> = {};
  for (const k of ["instagram", "tiktok", "facebook", "youtube"]) { const v = handle(form.get(k)); if (v) socials[k] = v; }
  const [p] = await db.insert(growthPartners).values({
    userId: user.id, legalFirst: first, legalLast: last, displayName: display, email, emailNorm: email, phone, phoneNorm: ph, dob, city, state, zip,
    photoUrl: stored.url, photoAccess: stored.access, socials, website: website || null, focus, status,
    statusNote: status === "waitlisted" ? (st?.open ? `${state} founding spots are full.` : `${state} isn't open for Growth Partners yet.`) : null,
    inviteId: ctx.invite?.id ?? null, invitedByPartnerId: ctx.by?.id ?? null, ip,
  }).onConflictDoNothing().returning();
  if (!p) { await deleteEvidence(stored.url); return bad("There's already a Growth Partner account for this login or contact."); }
  await logActivity({ actorUserId: user.id, action: "growth.registered", targetType: "growth_partner", targetId: p.id, after: { status, state, invite: ctx.invite?.id ?? null, by: ctx.by?.id ?? null } });
  await notifyPartner(p, status === "pending"
    ? { ref: "registered", title: "We received your Growth Partner account", body: "Nearest reviews every new partner. You'll get an email when you're approved — then you sign your agreements and get your links." }
    : { ref: "waitlisted", title: "You're on the Growth Partner waitlist", body: p.statusNote ?? "Every spot is taken right now. We'll email you if a spot opens." });
  const { notifyAdmins } = await import("@/lib/outreach");
  const { mainOwnerId } = await import("@/lib/partner");
  const main = await mainOwnerId();
  if (main) await notifyAdmins({ kind: "growth_registered", title: `New Growth Partner ${status === "pending" ? "to approve" : "on the waitlist"}: ${display} (${city}, ${state})`, href: "/admin/growth?tab=applications" }, [main]);
  return NextResponse.json({ ok: true, status });
}
