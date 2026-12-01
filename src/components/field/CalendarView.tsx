import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import type { FieldActor } from "@/lib/team";
import { ownerFirstName } from "@/lib/team";
import { calendarDays, ownerHours, calKind, hmLabel, minLabel, WEEKDAYS } from "@/lib/owner-calendar";
import { dayLabel } from "@/lib/field-tasks";
import { saveMyHours } from "@/app/calendar-actions";

/**
 * The owner's calendar (2026-11-30) — the owner sees "My calendar" (with her hours), assistants see "<Owner>'s calendar":
 * the next two weeks, what she's booked for and where, when she's open, and the days she's off.
 */
export async function CalendarView({ actor, base }: { actor: FieldActor; base: string }) {
  const owner = !actor.assistant;
  const ownerId = actor.ownerId;
  const [days, hours, boss] = await Promise.all([calendarDays(ownerId, 14), ownerHours(ownerId), ownerFirstName(ownerId)]);
  const me = owner ? "You" : boss;
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="card" style={{ gap: 8 }}>
        <span className="eyebrow">{owner ? "My calendar" : `${boss}'s calendar`} — next 2 weeks</span>
        <span className="xs muted">{owner
          ? "Meetings and drop-offs booked at organizations, team meetings, marketing drop-offs and pop-ups land here by themselves. Your assistants see it too and can only book you inside your open time."
          : `Where ${boss} is booked and when ${boss} is open. When you book a meeting or drop-off for ${boss}, pick an open time — the app won't take a time ${boss} isn't working or is already booked.`}</span>
        <span className="xs muted">{me} never work{owner ? "" : "s"} Saturdays or Sundays, and never before 10 AM on Mondays.</span>
      </section>
      {days.map((d) => (
        <section key={d.day} className="card" style={{ gap: 8, opacity: d.hours ? 1 : 0.7 }}>
          <div className="row between" style={{ flexWrap: "wrap", gap: 6 }}>
            <span className="b">{dayLabel(d.day)}</span>
            <span className={`tag ${d.hours ? "" : "bad"}`}>{d.hours ? `Working ${hmLabel(d.hours.start)}–${hmLabel(d.hours.end)}` : "Not available"}</span>
          </div>
          {d.items.length === 0 ? (d.hours ? <span className="small muted">Nothing booked.</span> : null) : (
            <div className="col" style={{ gap: 6 }}>
              {d.items.map((it) => (
                <div key={it.kind + it.id} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
                  <span className="small b" style={{ minWidth: 92 }}>{it.start == null ? "Any time" : `${minLabel(it.start)}${it.end ? `–${minLabel(Math.min(it.end, 24 * 60 - 1))}` : ""}`}</span>
                  <span className="tag">{calKind(it.kind)}</span>
                  {it.href ? <Link className="link small" href={`${base}${it.href}`}>{it.title}</Link> : <span className="small">{it.title}</span>}
                  {it.where && <span className="xs muted">{it.where}</span>}
                </div>
              ))}
            </div>
          )}
          {d.hours && <span className="xs" style={{ color: "var(--ok, inherit)" }}>{d.open.length ? `Open: ${d.open.map(([a, b]) => `${minLabel(a)}–${minLabel(b)}`).join(", ")}` : "No open time left this day."}</span>}
        </section>
      ))}
      {owner && (
        <section className="card" style={{ gap: 12 }} id="hours">
          <span className="eyebrow">My working hours</span>
          <span className="xs muted">Saturdays and Sundays are always off. Monday never starts before 10 AM.</span>
          <ActionForm action={saveMyHours} submitLabel="Save my hours" buttonClass="btn sm">
            {[1, 2, 3, 4, 5].map((d) => (
              <div key={d} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <span className="small b" style={{ minWidth: 96 }}>{WEEKDAYS[d]}</span>
                <input className="fin" type="time" name={`start${d}`} defaultValue={hours[d]?.start ?? (d === 1 ? "10:00" : "09:00")} min={d === 1 ? "10:00" : undefined} style={{ height: 40 }} />
                <span className="small">to</span>
                <input className="fin" type="time" name={`end${d}`} defaultValue={hours[d]?.end ?? "17:00"} style={{ height: 40 }} />
                <label className="check xs"><input type="checkbox" name={`off${d}`} defaultChecked={!hours[d]} /> Off this day</label>
              </div>
            ))}
          </ActionForm>
        </section>
      )}
    </div>
  );
}
