import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, liveClasses, classSeats, classModels, credits, users, cities } from "@/db";
import { getSettings } from "./settings";
import { inbox } from "./inbox";
import { sendEmail } from "./email";
import { fmtDate, fmtTime, money } from "./time";
import { abs } from "./public/site";

/**
 * Model Call Classes (2026-11-28, owner). A class Nearest runs (educator + date + place):
 *  1. Hairdressers in the chosen categories (and cities) buy a seat in Learn at Nearest / on their Home card.
 *  2. Once `minSeats` seats are paid, the class opens to models — it shows on Model Calls looking like any Model Call
 *     (no class wording), with two Nearest-set prices. Model spots = paid seats (never more models than hairdressers).
 *  3. Everything is paid to Nearest (no professional payout). Model spots are FINAL. If Nearest cancels (or the class
 *     doesn't reach its minimum by sign-up close), every seat and model gets the full amount back as Nearest credit.
 * No db.transaction (neon-http) — capacity is checked inside single INSERT … WHERE statements.
 */
export type LiveClass = typeof liveClasses.$inferSelect;
export const CLASS_HOLD_MIN = 30; // an unpaid checkout holds a seat / model spot this long
export const MODEL_MIN_AGE = 18;
const ID = /^[0-9a-f-]{36}$/;

export async function getClass(id: string) {
  if (!ID.test(id)) return null;
  return (await db.query.liveClasses.findFirst({ where: eq(liveClasses.id, id) })) ?? null;
}

/** Held = unpaid checkouts started in the last CLASS_HOLD_MIN minutes (they keep their spot until then). */
export async function classCounts(classId: string) {
  const r = (await db.execute(sql`select
      (select count(*)::int from class_seats where class_id = ${classId} and status = 'paid') as seats_paid,
      (select count(*)::int from class_seats where class_id = ${classId} and status = 'pending' and created_at > now() - make_interval(mins => ${CLASS_HOLD_MIN})) as seats_held,
      (select count(*)::int from class_models where class_id = ${classId} and status = 'paid') as models_paid,
      (select count(*)::int from class_models where class_id = ${classId} and status = 'pending' and created_at > now() - make_interval(mins => ${CLASS_HOLD_MIN})) as models_held,
      (select count(*)::int from class_models where class_id = ${classId} and status = 'paid' and option = 'hair') as models_hair,
      (select coalesce(sum(amount_cents), 0)::int from class_seats where class_id = ${classId} and status = 'paid') as seat_cents,
      (select coalesce(sum(amount_cents), 0)::int from class_models where class_id = ${classId} and status = 'paid') as model_cents`)).rows[0] as Record<string, number>;
  const n = (k: string) => Number(r?.[k] ?? 0);
  return { seatsPaid: n("seats_paid"), seatsHeld: n("seats_held"), modelsPaid: n("models_paid"), modelsHeld: n("models_held"), modelsHair: n("models_hair"), seatCents: n("seat_cents"), modelCents: n("model_cents") };
}

export const seatsLeft = (c: LiveClass, k: Awaited<ReturnType<typeof classCounts>>) => Math.max(0, c.seats - k.seatsPaid - k.seatsHeld);
export const modelSpotsLeft = (k: Awaited<ReturnType<typeof classCounts>>) => Math.max(0, k.seatsPaid - k.modelsPaid - k.modelsHeld);
export const signupOpen = (c: LiveClass) => c.status === "published" && c.signupClosesAt.getTime() > Date.now() && c.startsAt.getTime() > Date.now();
/** Models can book once the class will run (minimum reached) until it starts. */
export const openToModels = (c: LiveClass, k: Awaited<ReturnType<typeof classCounts>>) => c.status === "published" && k.seatsPaid >= c.minSeats && c.startsAt.getTime() > Date.now();

/** Every 30 minutes from the start until there's still time for the service. */
export function arrivalTimes(c: LiveClass) {
  const out: Date[] = [];
  const last = c.endsAt.getTime() - c.serviceMinutes * 60_000;
  for (let t = c.startsAt.getTime(); t <= last; t += 30 * 60_000) out.push(new Date(t));
  return out.length ? out : [c.startsAt];
}

export async function bookingFeeCents() {
  return Math.max(0, Number((await getSettings())["fees.service_fee_cents"] ?? 500));
}

/** The person's own Nearest credit (not promotional, not tied to a professional). */
export async function generalCredit(userId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${credits.amountCents}), 0)::int` }).from(credits)
    .where(and(eq(credits.studentId, userId), isNull(credits.proId), eq(credits.promo, false)));
  return Math.max(0, Number(r?.n ?? 0));
}

/** Credit to use against a price: all of it, but never leave a card charge between $0 and Stripe's $0.50 minimum. */
export function creditToUse(price: number, balance: number) {
  let use = Math.min(balance, price);
  if (price - use > 0 && price - use < 50) use = Math.max(0, price - 50);
  return use;
}

/** The service categories a professional offers. */
async function proCategoryIds(userId: string) {
  const r = await db.execute<{ id: number }>(sql`select distinct category_id as id from pro_services where user_id = ${userId}`);
  return r.rows.map((x) => Number(x.id));
}

/** Who a class is for: pros offering any chosen category, in the chosen cities (null = every city). */
export async function audienceFor(c: Pick<LiveClass, "categoryIds" | "cityIds">) {
  if (!c.categoryIds?.length) return [] as { id: string; email: string | null; first: string | null }[];
  const cityPart = c.cityIds?.length ? sql`and pp.city_id in (${sql.join(c.cityIds.map((x) => sql`${x}`), sql`, `)})` : sql``;
  const r = await db.execute<{ id: string; email: string | null; first: string | null }>(sql`select distinct u.id, u.email, u.first_name as first
    from users u join professional_profiles pp on pp.user_id = u.id
    where u.status <> 'deactivated' and pp.entry_paid_at is not null ${cityPart}
      and exists (select 1 from pro_services s where s.user_id = u.id and s.category_id in (${sql.join(c.categoryIds.map((x) => sql`${x}`), sql`, `)}))`);
  return r.rows;
}

/** Classes a professional can see: published, sign-up still open (or they already have a seat), in their categories/city. */
export async function classesForPro(userId: string) {
  const [cats, profile] = await Promise.all([proCategoryIds(userId), db.query.professionalProfiles.findFirst({ where: (p, { eq: e }) => e(p.userId, userId), columns: { cityId: true } })]);
  const rows = await db.select().from(liveClasses).where(eq(liveClasses.status, "published")).orderBy(asc(liveClasses.startsAt));
  const mine = new Set((await db.select({ id: classSeats.classId }).from(classSeats).where(and(eq(classSeats.proId, userId), eq(classSeats.status, "paid")))).map((x) => x.id));
  return rows.filter((c) => {
    if (mine.has(c.id)) return c.startsAt.getTime() > Date.now() - 86_400_000;
    if (!signupOpen(c)) return false;
    if (!c.categoryIds.some((id) => cats.includes(id))) return false;
    if (c.cityIds?.length && !(profile?.cityId && c.cityIds.includes(profile.cityId))) return false;
    return true;
  }).map((c) => ({ c, mine: mine.has(c.id) }));
}

/** Classes open to models, for the Model Calls page (looks like any Model Call). */
export async function classCallsForModels() {
  const rows = await db.select({ c: liveClasses, city: cities.name }).from(liveClasses).leftJoin(cities, eq(cities.id, liveClasses.cityId))
    .where(eq(liveClasses.status, "published")).orderBy(asc(liveClasses.startsAt));
  const out = [];
  for (const r of rows) {
    const k = await classCounts(r.c.id);
    if (openToModels(r.c, k)) out.push({ c: r.c, city: r.city, left: modelSpotsLeft(k), total: k.seatsPaid });
  }
  return out;
}

export function modelAge(dob: string | null | undefined) {
  if (!dob) return null;
  const d = new Date(`${dob}T12:00:00Z`), now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

/** Reserve a seat: one per professional, inside the seat limit (checked in the insert). Returns the pending seat. */
export async function holdSeat(c: LiveClass, proId: string) {
  if (!signupOpen(c)) return { error: "Sign-up for this class is closed." };
  const had = await db.query.classSeats.findFirst({ where: and(eq(classSeats.classId, c.id), eq(classSeats.proId, proId)) });
  if (had?.status === "paid") return { error: "You already have a seat in this class." };
  if (had) await db.delete(classSeats).where(and(eq(classSeats.id, had.id), eq(classSeats.status, "pending")));
  const r = await db.execute<{ id: string }>(sql`insert into class_seats (class_id, pro_id, status, amount_cents, consent_at)
    select ${c.id}, ${proId}, 'pending', ${c.seatPriceCents}, now()
    where (select count(*) from class_seats where class_id = ${c.id} and (status = 'paid' or (status = 'pending' and created_at > now() - make_interval(mins => ${CLASS_HOLD_MIN})))) < ${c.seats}
    returning id`);
  const id = r.rows[0]?.id;
  return id ? { id } : { error: "This class is full." };
}

/** Hold a model spot: one per person, never more models than paid seats (checked in the insert). */
export async function holdModel(c: LiveClass, userId: string, option: "own" | "hair", arriveAt: Date) {
  const k = await classCounts(c.id);
  if (!openToModels(c, k)) return { error: "This model call isn't taking bookings right now." };
  const had = await db.query.classModels.findFirst({ where: and(eq(classModels.classId, c.id), eq(classModels.userId, userId)) });
  if (had?.status === "paid") return { error: "You already have a spot in this model call." };
  if (had) await db.delete(classModels).where(and(eq(classModels.id, had.id), eq(classModels.status, "pending")));
  const amount = option === "hair" ? c.priceHairCents : c.priceOwnCents;
  const fee = Math.min(await bookingFeeCents(), amount);
  const r = await db.execute<{ id: string }>(sql`insert into class_models (class_id, user_id, option, arrive_at, status, amount_cents, fee_cents, consent_at)
    select ${c.id}, ${userId}, ${option}, ${arriveAt.toISOString()}, 'pending', ${amount}, ${fee}, now()
    where (select count(*) from class_models where class_id = ${c.id} and (status = 'paid' or (status = 'pending' and created_at > now() - make_interval(mins => ${CLASS_HOLD_MIN}))))
        < (select count(*) from class_seats where class_id = ${c.id} and status = 'paid')
    returning id`);
  const id = r.rows[0]?.id;
  return id ? { id, amount } : { error: "All model spots are taken." };
}

/**
 * Mark a seat / model spot paid (checkout finished, or credit covered it). Idempotent — only a pending row changes.
 * Spends the credit it planned to use, numbers the seat, pairs models, and tells the person.
 */
export async function markClassPaid(kind: "seat" | "model", id: string, sessionId?: string | null) {
  const table = kind === "seat" ? "class_seats" : "class_models";
  const r = await db.execute<{ id: string; class_id: string; user_id: string; credit_cents: number; amount_cents: number }>(sql`
    update ${sql.raw(table)} set status = 'paid', paid_at = now()${sessionId ? sql`, stripe_session_id = ${sessionId}` : sql``}
    where id = ${id} and status = 'pending'
    returning id, class_id, ${sql.raw(kind === "seat" ? "pro_id" : "user_id")} as user_id, credit_cents, amount_cents`);
  const row = r.rows[0];
  if (!row) return false;
  const c = await getClass(row.class_id);
  if (Number(row.credit_cents) > 0) {
    await db.insert(credits).values({ studentId: row.user_id, amountCents: -Number(row.credit_cents), reason: kind === "seat" ? `Class seat — ${c?.title ?? "class"}` : `Model call — ${c?.modelTitle ?? "model call"}` });
  }
  if (kind === "seat") {
    await db.execute(sql`update class_seats set seat_no = (select coalesce(max(seat_no), 0) + 1 from class_seats where class_id = ${row.class_id} and seat_no is not null) where id = ${row.id} and seat_no is null`);
  }
  await pairModels(row.class_id);
  if (c) {
    const u = await db.query.users.findFirst({ where: eq(users.id, row.user_id), columns: { email: true } });
    const when = `${fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} at ${fmtTime(kind === "seat" ? c.startsAt : await arriveOf(row.id))}`;
    if (kind === "seat") {
      await inbox(row.user_id, { kind: "class", title: `Your seat is reserved — ${c.title}`, body: `${when}. We'll pair you with a model before the class.`, href: `/pro/learn/class/${c.id}` });
      await sendEmail({ to: u?.email, subject: `Your seat: ${c.title}`, heading: "Your seat is reserved", lines: [`${c.title} with ${c.educatorName}.`, `${when}.`, `Paid: ${money(Number(row.amount_cents))}. We'll pair you with a model before the class.`], button: { label: "See the class", url: abs(`/pro/learn/class/${c.id}`) } });
    } else {
      await inbox(row.user_id, { kind: "class", title: `You're booked — ${c.modelTitle}`, body: `${when}.`, href: `/book/class/${c.id}` });
      await sendEmail({ to: u?.email, subject: `You're booked: ${c.modelTitle}`, heading: "You're booked", lines: [`${c.modelTitle} model call.`, `Arrive ${when}.`, `Paid: ${money(Number(row.amount_cents))}. Model call bookings are final.`], button: { label: "See my booking", url: abs(`/book/class/${c.id}`) } });
    }
  }
  return true;
}

async function arriveOf(modelId: string) {
  const m = await db.query.classModels.findFirst({ where: eq(classModels.id, modelId), columns: { arriveAt: true } });
  return m?.arriveAt ?? new Date();
}

/** Pair each paid model without a hairdresser with the next paid seat that has no model (first paid, first paired). */
export async function pairModels(classId: string) {
  const [seats, models] = await Promise.all([
    db.select().from(classSeats).where(and(eq(classSeats.classId, classId), eq(classSeats.status, "paid"))).orderBy(asc(classSeats.seatNo), asc(classSeats.paidAt)),
    db.select().from(classModels).where(and(eq(classModels.classId, classId), eq(classModels.status, "paid"))).orderBy(asc(classModels.paidAt)),
  ]);
  const taken = new Set(models.map((m) => m.seatId).filter(Boolean));
  const free = seats.filter((s) => !taken.has(s.id));
  for (const m of models) {
    if (m.seatId || !free.length) continue;
    const s = free.shift()!;
    await db.update(classModels).set({ seatId: s.id }).where(and(eq(classModels.id, m.id), isNull(classModels.seatId)));
  }
}

/** Finish a Stripe Checkout (success page or webhook). metadata: kind "class", type seat|model, id. */
export async function confirmClassCheckout(sessionId: string) {
  const { stripe } = await import("./stripe");
  const s = await stripe().checkout.sessions.retrieve(sessionId);
  if (s.payment_status !== "paid" || s.metadata?.kind !== "class") return false;
  const type = s.metadata.type === "seat" ? "seat" : "model";
  return markClassPaid(type, String(s.metadata.id ?? ""), s.id);
}

/** Card part of a seat / model spot: Stripe Checkout for the price minus credit, or paid right away when credit covers it. */
export async function payForClass(kind: "seat" | "model", rowId: string, userId: string, email: string | null, name: string, priceCents: number, back: string, done: string) {
  const use = creditToUse(priceCents, await generalCredit(userId));
  const table = kind === "seat" ? classSeats : classModels;
  await db.update(table).set({ creditCents: use }).where(eq(table.id, rowId));
  if (priceCents - use <= 0) { await markClassPaid(kind, rowId); return done; }
  const { stripe } = await import("./stripe");
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: priceCents - use, product_data: { name } } }],
    ...(email ? { customer_email: email } : {}),
    metadata: { kind: "class", type: kind, id: rowId },
    payment_intent_data: { metadata: { kind: "class", type: kind, id: rowId } },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: `${abs(done)}${done.includes("?") ? "&" : "?"}session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: abs(back),
  }, { idempotencyKey: `class-${kind}-${rowId}-${use}` });
  await db.update(table).set({ stripeSessionId: session.id }).where(eq(table.id, rowId));
  return session.url!;
}

/**
 * Cancel a class: every paid seat and model spot gets its FULL amount back as Nearest credit (never cash), everyone is
 * told. Used by the owner (Cancel class) and by the nightly check when the minimum isn't reached by sign-up close.
 */
export async function cancelClass(classId: string, reason: string) {
  const r = await db.execute<{ id: string }>(sql`update live_classes set status = 'cancelled', cancelled_at = now(), cancel_reason = ${reason}, updated_at = now()
    where id = ${classId} and status in ('draft', 'published') returning id`);
  if (!r.rows[0]) return { seats: 0, models: 0 };
  const c = (await getClass(classId))!;
  const seats = (await db.execute<{ id: string; pro_id: string; amount_cents: number }>(sql`update class_seats set status = 'credited' where class_id = ${classId} and status = 'paid' returning id, pro_id, amount_cents`)).rows;
  const models = (await db.execute<{ id: string; user_id: string; amount_cents: number }>(sql`update class_models set status = 'credited' where class_id = ${classId} and status = 'paid' returning id, user_id, amount_cents`)).rows;
  for (const s of seats) {
    await db.insert(credits).values({ studentId: s.pro_id, amountCents: Number(s.amount_cents), reason: `Class cancelled — ${c.title}` });
    await inbox(s.pro_id, { kind: "class", title: `Class cancelled — ${c.title}`, body: `${money(Number(s.amount_cents))} is back in your account as Nearest credit. ${reason}`, href: "/pro/learn" });
  }
  for (const m of models) {
    await db.insert(credits).values({ studentId: m.user_id, amountCents: Number(m.amount_cents), reason: `Model call cancelled — ${c.modelTitle}` });
    await inbox(m.user_id, { kind: "class", title: `Model call cancelled — ${c.modelTitle}`, body: `${money(Number(m.amount_cents))} is back in your account as Nearest credit.`, href: "/credits" });
  }
  const emails = await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, [...seats.map((s) => s.pro_id), ...models.map((m) => m.user_id), "00000000-0000-0000-0000-000000000000"]));
  for (const e of emails) {
    const amt = Number(seats.find((s) => s.pro_id === e.id)?.amount_cents ?? models.find((m) => m.user_id === e.id)?.amount_cents ?? 0);
    await sendEmail({ to: e.email, subject: `Cancelled: ${seats.some((s) => s.pro_id === e.id) ? c.title : c.modelTitle}`, heading: "This one is cancelled", lines: [`${fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} is cancelled.`, `${money(amt)} is back in your Nearest account as credit you can use on Nearest.`] });
  }
  return { seats: seats.length, models: models.length };
}

/** Nightly (cron sweep): classes whose sign-up closed without enough hairdressers are cancelled; past classes are done. */
export async function runLiveClasses() {
  const short = await db.select().from(liveClasses).where(and(eq(liveClasses.status, "published"), sql`${liveClasses.signupClosesAt} < now()`));
  let cancelled = 0;
  for (const c of short) {
    const k = await classCounts(c.id);
    if (k.seatsPaid < c.minSeats) { await cancelClass(c.id, `It didn't reach ${c.minSeats} hairdressers by the sign-up date.`); cancelled++; }
  }
  await db.execute(sql`update live_classes set status = 'done', updated_at = now() where status = 'published' and ends_at < now() - interval '12 hours'`);
  await db.execute(sql`delete from class_seats where status = 'pending' and created_at < now() - interval '1 day'`);
  await db.execute(sql`delete from class_models where status = 'pending' and created_at < now() - interval '1 day'`);
  return { cancelled };
}

/** Tell the audience about a newly published class (inbox always; email when the owner ticked "send a notice"). */
export async function announceClass(c: LiveClass) {
  const people = await audienceFor(c);
  for (const p of people) {
    await inbox(p.id, { kind: "class", title: `New hands-on class — ${c.title}`, body: `${c.educatorName} · ${fmtDate(c.startsAt, { weekday: "short", month: "short", day: "numeric" })}. ${c.seats} seats.`, href: `/pro/learn/class/${c.id}` });
    if (c.notify) await sendEmail({ to: p.email, subject: `New hands-on class: ${c.title}`, heading: c.title, lines: [`Taught by ${c.educatorName}${c.educatorTitle ? `, ${c.educatorTitle}` : ""}.`, `${fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} at ${fmtTime(c.startsAt)}.`, `${c.seats} seats · ${money(c.seatPriceCents)} per seat. You'll work on a real model.`], button: { label: "Reserve my seat", url: abs(`/pro/learn/class/${c.id}`) } });
  }
  return people.length;
}
