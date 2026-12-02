import Link from "next/link";
import type { FieldActor } from "@/lib/team";
import { addDays, centralToday, dayLabel } from "@/lib/field-tasks";
import { teamDay, hoursGrid, hm, didAnything, WORK_REPORT_START } from "@/lib/work-day";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });

/** Daily work report (owners only): hours since Monday Nov 30 + what each assistant worked on that day. Emailed every morning too. */
export async function WorkDayCard({ actor, base, day }: { actor: FieldActor; base: string; day: string }) {
  const [team, grid] = await Promise.all([teamDay(actor.scope, day), hoursGrid(actor.scope, WORK_REPORT_START, centralToday())]);
  return (
    <section id="work-day" className="card" style={{ gap: 14 }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
        <span className="eyebrow">Daily work report · {dayLabel(day)}</span>
        <span className="row" style={{ gap: 10 }}>
          {day > WORK_REPORT_START && <Link className="link xs" href={`${base}/reports?day=${addDays(day, -1)}#work-day`}>← Day before</Link>}
          {day < centralToday() && <Link className="link xs" href={`${base}/reports?day=${addDays(day, 1)}#work-day`}>Next day →</Link>}
        </span>
      </div>
      <span className="xs muted">Only you see this. It&apos;s emailed to you every morning for the day before. Time worked only counts time followed by something she saved; open time with nothing saved is shown separately and not counted.</span>

      <span className="eyebrow">Hours worked since {dayLabel(WORK_REPORT_START)}</span>
      {grid.people.length === 0 ? <span className="small muted">No assistants yet.</span> : (
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Who</th>{grid.days.map((d) => <th key={d} className="num"><Link className="link" href={`${base}/reports?day=${d}#work-day`}>{dayLabel(d)}</Link></th>)}<th className="num">Total</th></tr></thead>
          <tbody>{grid.people.map((p) => <tr key={p.id}><td className="b">{p.name}</td>{p.per.map((m, i) => <td key={grid.days[i]} className="num">{m ? hm(m) : "—"}</td>)}<td className="num b">{hm(p.total)}</td></tr>)}</tbody></table></div>
      )}

      <span className="eyebrow">What they worked on · {dayLabel(day)}</span>
      {team.length === 0 ? <span className="small muted">No assistants yet.</span> : team.map((a) => (
        <div key={a.assistantId} className="col fsep" style={{ gap: 6, paddingBottom: 10 }}>
          <p className="p small"><b>{a.name}</b> — {didAnything(a) ? <>worked <b>{hm(a.worked)}</b>{a.firstAt && a.lastAt ? ` · first seen ${clock(a.firstAt)}, last seen ${clock(a.lastAt)}` : ""}{a.open > 0 ? ` · ${hm(a.open)} open with nothing saved (not counted)` : ""}</> : "didn't sign in or work"}</p>
          {didAnything(a) && <>
            <p className="p small"><b>Finished ({a.finished.length}):</b> {a.finished.length ? a.finished.map((t) => `${t.title} (${clock(t.at)})`).join("; ") : "none"}</p>
            {a.started.length > 0 && <p className="p small"><b>Started, not finished:</b> {a.started.map((t) => t.title).join("; ")}</p>}
            <p className="p small"><b>Calls and emails logged ({a.calls.length}):</b> {a.calls.length ? a.calls.map((c) => `${c.org} — ${c.outcome} (${clock(c.at)})`).join("; ") : "none"}</p>
            {(a.saved.length > 0 || a.training > 0) && <p className="p small"><b>Also:</b> {[...a.saved.map((s) => s.label), ...(a.training ? [`${a.training} training step${a.training === 1 ? "" : "s"}`] : [])].join(", ")}</p>}
          </>}
        </div>
      ))}
    </section>
  );
}
