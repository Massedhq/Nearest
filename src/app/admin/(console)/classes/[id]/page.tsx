import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, categories, cities, classModels, classSeats, users } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { Uploader } from "@/components/Uploader";
import { LiveClassForm } from "@/components/LiveClassForm";
import { requireMainOwner } from "@/lib/admin";
import { classCounts, getClass, modelSpotsLeft, openToModels, seatsLeft } from "@/lib/live-classes";
import { abs } from "@/lib/public/site";
import { fmtDate, fmtTime, money } from "@/lib/time";
import { addClassPhotos, cancelClassAction, publishClass, removeClassPhoto, setPairing } from "@/app/admin/class-actions";

export const metadata = { title: "Model Call Class" };
export const dynamic = "force-dynamic";

const nameOf = (u?: { firstName: string | null; lastName: string | null; email: string | null }) => (u ? [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "—" : "—");

export default async function ClassAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { user } = await requireMainOwner({ page: true });
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getClass(id);
  if (!c) notFound();
  const [k, cats, seats, models, cityRows] = await Promise.all([
    classCounts(c.id),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort), asc(categories.name)),
    db.select().from(classSeats).where(and(eq(classSeats.classId, c.id), eq(classSeats.status, "paid"))).orderBy(asc(classSeats.seatNo)),
    db.select().from(classModels).where(and(eq(classModels.classId, c.id), eq(classModels.status, "paid"))).orderBy(asc(classModels.arriveAt)),
    db.select({ id: cities.id, name: cities.name }).from(cities).where(inArray(cities.id, [c.cityId, ...(c.cityIds ?? [])].filter((x): x is number => !!x))),
  ]);
  const ids = [...seats.map((s) => s.proId), ...models.map((m) => m.userId)];
  const people = ids.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email }).from(users).where(inArray(users.id, ids)) : [];
  const person = (uid: string) => people.find((p) => p.id === uid);
  const cityName = cityRows.find((x) => x.id === c.cityId)?.name;
  const audienceCities = (c.cityIds ?? []).map((x) => cityRows.find((r) => r.id === x)?.name).filter(Boolean).join(", ");
  const share = abs(`/mc/${c.id}`);
  const live = openToModels(c, k);
  const open = c.status === "draft" || c.status === "published";
  return (
    <>
      <AdminHead eyebrow="Model Call Class" title={c.title} />
      <Link className="link small" href="/admin/classes">← All classes</Link>
      {sp.saved && <div className="card ok small">Saved as a draft. Add 1–3 photos, then publish.</div>}
      {c.status === "cancelled" && <div className="card warn small">Cancelled{c.cancelReason ? ` — ${c.cancelReason}` : ""}. Everyone who paid got Nearest credit.</div>}

      <div className="card" style={{ gap: 10 }}>
        <div className="row g16" style={{ flexWrap: "wrap" }}>
          <div className="col g4"><span className="xs muted">Hairdresser seats</span><span className="b">{k.seatsPaid} / {c.seats}</span><span className="xs muted">min {c.minSeats} · {seatsLeft(c, k)} left</span></div>
          <div className="col g4"><span className="xs muted">Models</span><span className="b">{k.modelsPaid} / {k.seatsPaid}</span><span className="xs muted">{k.modelsHair} hair included · {modelSpotsLeft(k)} open</span></div>
          <div className="col g4"><span className="xs muted">Collected</span><span className="b">{money(k.seatCents + k.modelCents)}</span><span className="xs muted">seats {money(k.seatCents)} · models {money(k.modelCents)}</span></div>
          <div className="col g4"><span className="xs muted">Models can book</span><span className="b">{live ? "Yes" : "Not yet"}</span><span className="xs muted">{live ? "Listed on Model Calls" : `Opens at ${c.minSeats} paid seats`}</span></div>
        </div>
        <span className="small muted">{fmtDate(c.startsAt, { weekday: "long", month: "long", day: "numeric" })} · {fmtTime(c.startsAt)}–{fmtTime(c.endsAt)} · {cityName ?? ""} · sign-up closes {fmtDate(c.signupClosesAt)}</span>
        <div className="row g8" style={{ flexWrap: "wrap", alignItems: "center" }}>
          <span className="small">Share link for models (anyone 18+):</span><span className="xs muted" style={{ overflowWrap: "anywhere" }}>{share}</span><CopyButton text={share} />
        </div>
        {c.status === "draft" && (
          <ActionForm action={publishClass} submitLabel="Publish to professionals" className="row g8"><input type="hidden" name="id" value={c.id} /></ActionForm>
        )}
      </div>

      <div className="acols">
        <div className="col g16">
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Photos ({c.photos.length}/3)</span>
            <div className="row g8" style={{ flexWrap: "wrap" }}>
              {c.photos.map((p) => (
                <div key={p} className="col g4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p} alt="" style={{ width: 110, aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 10 }} />
                  {open && <form action={removeClassPhoto}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="url" value={p} /><button className="link xs" type="submit">Remove</button></form>}
                </div>
              ))}
            </div>
            {open && c.photos.length < 3 && <Uploader userId={user.id} folder="class" root="students" save={addClassPhotos.bind(null, c.id)} label="Add photos (the look models will get)" />}
          </div>

          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">Pairing</span>
            <span className="xs muted">First paid, first paired. Change anyone below.</span>
            {models.length === 0 && <span className="small muted">No models yet.</span>}
            <div style={{ overflowX: "auto" }}>
              <table className="tbl small">
                <thead><tr><th>Model</th><th>Arrives</th><th>Option</th><th>Hairdresser</th></tr></thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id}>
                      <td>{nameOf(person(m.userId))}</td>
                      <td>{fmtTime(m.arriveAt)}</td>
                      <td>{m.option === "hair" ? "Hair included" : "Own hair"}</td>
                      <td>
                        <form action={setPairing} className="row g4">
                          <input type="hidden" name="modelId" value={m.id} />
                          <select name="seatId" defaultValue={m.seatId ?? ""}>
                            <option value="">Not paired</option>
                            {seats.map((s) => <option key={s.id} value={s.id}>#{s.seatNo ?? "?"} {nameOf(person(s.proId))}</option>)}
                          </select>
                          <button className="link xs" type="submit">Save</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <span className="eyebrow" style={{ marginTop: 8 }}>Hairdressers ({seats.length})</span>
            {seats.map((s) => <span key={s.id} className="small">#{s.seatNo ?? "?"} {nameOf(person(s.proId))} · {money(s.amountCents)}{s.creditCents ? ` (${money(s.creditCents)} credit)` : ""}</span>)}
          </div>

          {open && (
            <div className="card" style={{ gap: 10 }}>
              <span className="eyebrow">Cancel this class</span>
              <span className="xs muted">Everyone who paid gets the full amount back as Nearest credit and an email.</span>
              <ActionForm action={cancelClassAction} submitLabel="Cancel class and give credit" buttonClass="btn ghost">
                <input type="hidden" name="id" value={c.id} />
                <label className="field"><span>Reason (they&apos;ll see it)</span><input name="reason" maxLength={300} placeholder="The educator can't make it." /></label>
              </ActionForm>
            </div>
          )}
        </div>
        <div className="card" style={{ gap: 12 }}>
          <span className="eyebrow">Edit</span>
          {open ? <LiveClassForm c={c} categories={cats} cityName={cityName} audienceCities={audienceCities} paid={k.seatsPaid > 0 || k.modelsPaid > 0} /> : <span className="small muted">This class is {c.status}.</span>}
        </div>
      </div>
    </>
  );
}
