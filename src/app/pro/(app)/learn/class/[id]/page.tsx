import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, cities, classModels, classSeats, users } from "@/db";
import { requirePro } from "@/lib/pro";
import { TopBar } from "@/components/TopBar";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { ClassSeatsBar } from "@/components/ClassSeatsBar";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { classCounts, classesForPro, confirmClassCheckout, getClass, seatsLeft, signupOpen } from "@/lib/live-classes";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { reserveSeat } from "@/app/class-actions";

export const metadata = { title: "Hands-on class" };
export const dynamic = "force-dynamic";

/** Hairdresser side of a Model Call Class: details, seats left, reserve + pay; after paying, seat, model and address. */
export default async function ProClass({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; session_id?: string }> }) {
  const { user } = await requirePro();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (sp.session_id && /^cs_[A-Za-z0-9_]+$/.test(sp.session_id)) await confirmClassCheckout(sp.session_id).catch(() => false);
  const c = await getClass(id);
  if (!c || c.status === "draft") notFound();
  const seat = await db.query.classSeats.findFirst({ where: and(eq(classSeats.classId, c.id), eq(classSeats.proId, user.id)) });
  const paid = seat?.status === "paid";
  if (!paid && !(await classesForPro(user.id)).some((x) => x.c.id === c.id) && c.status !== "cancelled") notFound();
  const k = await classCounts(c.id);
  const left = seatsLeft(c, k);
  const city = c.cityId ? (await db.query.cities.findFirst({ where: eq(cities.id, c.cityId), columns: { name: true } }))?.name : null;
  const soon = c.startsAt.getTime() - Date.now() < 2 * 86_400_000;
  const model = paid && soon ? await db.select({ first: users.firstName, arrive: classModels.arriveAt, option: classModels.option }).from(classModels).innerJoin(users, eq(users.id, classModels.userId)).where(and(eq(classModels.seatId, seat!.id), eq(classModels.status, "paid"))).limit(1) : [];
  return (
    <div className="scr">
      <TopBar title="Hands-on class" back="/pro/learn" />
      <div className="body">
        {sp.paid && paid && <div className="card ok small"><span className="b">Your seat is reserved.</span> We sent the details to your email.</div>}
        {sp.paid && !paid && <div className="card small">Your payment is still processing — refresh in a moment.</div>}
        {c.status === "cancelled" && <div className="card warn small">This class was cancelled{c.cancelReason ? ` — ${c.cancelReason}` : ""}. {seat?.status === "credited" ? `${money(seat.amountCents)} is back in your account as Nearest credit.` : ""}</div>}
        <ModelCallGallery photos={c.photos} video={null} alt={c.title} />
        <div className="card" style={{ gap: 8 }}>
          <span className="tag" style={{ alignSelf: "flex-start" }}>Hands-on class</span>
          <span className="disp h2">{c.title}</span>
          <span className="small">with <span className="b">{c.educatorName}</span>{c.educatorTitle ? `, ${c.educatorTitle}` : ""}</span>
          <div className="row small"><Icon name="cal" size="s" /> {fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} · {fmtTime(c.startsAt)}–{fmtTime(c.endsAt)}</div>
          {city && <div className="row small"><Icon name="pin" size="s" /> {city}{paid && c.place ? ` — ${c.place}` : " (address after you reserve)"}</div>}
          <span className="b" style={{ color: "#E3C58A" }}>{money(c.seatPriceCents)} per seat</span>
          {c.status === "published" && <ClassSeatsBar left={left} total={c.seats} />}
        </div>
        {c.description && <div className="card" style={{ gap: 6 }}><span className="eyebrow">What you&apos;ll learn</span><p className="small p" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.description}</p></div>}
        <div className="card small" style={{ gap: 6 }}>
          <span className="eyebrow">How it works</span>
          <span>You learn the look from {c.educatorName}, then do it yourself on a real model at your seat. Nearest books the models — one per seat.</span>
          <span>The class runs once {c.minSeats} hairdressers sign up. If it doesn&apos;t by {fmtDate(c.signupClosesAt, { month: "long", day: "numeric" })}, it&apos;s cancelled and your seat price comes back as Nearest credit.</span>
        </div>
        {paid ? (
          <div className="card ok" style={{ gap: 6 }}>
            <span className="b">You&apos;re in{seat?.seatNo ? ` — seat #${seat.seatNo}` : ""}.</span>
            {model[0]
              ? <span className="small">Your model: {model[0].first ?? "Your model"} · arrives {fmtTime(model[0].arrive)} · {model[0].option === "hair" ? "hair included (we bring it)" : "bringing their own hair"}</span>
              : <span className="small">We&apos;ll show your model here 2 days before the class.</span>}
          </div>
        ) : c.status === "published" && signupOpen(c) && left > 0 ? (
          <ActionForm action={reserveSeat} submitLabel={`Reserve my seat — ${money(c.seatPriceCents)}`}>
            <input type="hidden" name="classId" value={c.id} />
            <label className="check small"><input type="checkbox" name="agree" required /> I understand seats are final. If Nearest cancels or the class doesn&apos;t reach {c.minSeats} hairdressers, I get the seat price back as Nearest credit. Photos and video may be taken during the class and used by Nearest.</label>
          </ActionForm>
        ) : c.status === "published" ? <div className="card small">{left > 0 ? "Sign-up for this class is closed." : "This class is full."}</div> : null}
      </div>
    </div>
  );
}
