import Link from "next/link";
import { kindLabel, missingFor, officeLine, STATUS_LABEL, INTEREST, SCHOOL_KINDS, SUGGESTION_STATUS, type SchoolFilters, listSchools, schoolDetail, listSuggestions, teamFeed } from "@/lib/hub/data";
import { deleteSchool, setSchoolInterest, deleteContact, moveContactUp, deleteNote, setSuggestion } from "@/app/hub/actions";
import { EditSchoolForm, ContactForm, NoteForm, SuggestionForm } from "./HubForms";
import { HubConfirm } from "./HubConfirm";

const fmt = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
const tel = (p: string) => `tel:${p.replace(/[^0-9+]/g, "")}`;
const tone = (s: string) => (s === "ready" ? "pill good" : s === "not_interested" ? "pill bad" : "pill warn");

/** Schools list with search + filters (Hub home and admin). */
export async function SchoolList({ base, f }: { base: string; f: SchoolFilters }) {
  const rows = await listSchools(f);
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams(); const all = { ...f, ...over };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString(); return s ? `?${s}` : "";
  };
  const chip = (on: boolean) => (on ? "pill good" : "pill");
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>Schools</h3>
        <Link className="btn sm" href={`${base}/school/new`}>+ Add a school</Link>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <Link href={`${base}${qs({ status: undefined })}`} className={chip(!f.status)}>All</Link>
        {Object.entries(STATUS_LABEL).map(([k, v]) => <Link key={k} href={`${base}${qs({ status: k })}`} className={chip(f.status === k)}>{v}</Link>)}
      </div>
      <form method="get" className="row" style={{ gap: 8 }}>
        {f.status && <input type="hidden" name="status" value={f.status} />}
        <input type="text" name="q" defaultValue={f.q ?? ""} placeholder="Search school, city, counselor…" style={{ flex: "1 1 200px" }} aria-label="Search" />
        <select name="kind" defaultValue={f.kind ?? ""} style={{ flex: "0 1 180px" }} aria-label="Type of school">
          <option value="">Every type</option>{SCHOOL_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <button className="btn ghost sm" type="submit">Search</button>
      </form>
      {!rows.length ? <p className="muted" style={{ margin: 0 }}>{f.q || f.kind || f.status ? "No schools match." : "No schools yet. Tap + Add a school to start."}</p> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map((s) => (
            <Link key={s.id} href={`${base}/school/${s.id}`} style={{ textDecoration: "none", color: "inherit", border: "1px solid #E6E1D8", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="row" style={{ justifyContent: "space-between", gap: 6 }}><span className="b">{s.name}</span><span className={tone(s.status)}>{STATUS_LABEL[s.status] ?? s.status}</span></span>
              <span className="sm muted">{kindLabel(s.kind)}{s.city ? ` · ${s.city}, ${s.state}` : ""}{s.district ? ` · ${s.district}` : ""}</span>
              <span className="sm">{s.main ? <>{s.main.name || "Unnamed"}{s.main.title ? `, ${s.main.title}` : ""}{s.contacts > 1 ? ` + ${s.contacts - 1} more` : ""}</> : <span className="na">No counselor added yet</span>}</span>
              {s.status === "collecting" && s.missing.length > 0 && <span className="xs muted">Still need: {s.missing.join(", ")}</span>}
              <span className="xs muted">Added by {(s.addedByName ?? "—").replace(/\s*\(H\d+\)$/, "")} · {fmt(s.createdAt)}{s.updatedByName ? ` · last change by ${s.updatedByName.replace(/\s*\(H\d+\)$/, "")}` : ""}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Team feed (2026-12-27, owner): every school and contact anyone added, newest first — on everyone's dashboard. */
export async function TeamFeed({ base }: { base: string }) {
  const items = await teamFeed(30);
  return (
    <div className="card" id="team">
      <h3>Added by the team</h3>
      <p className="sm muted" style={{ margin: 0 }}>Everything anyone on the team adds shows here for everybody. Check it before you call a school, so two people don&apos;t contact the same place.</p>
      {!items.length ? <p className="muted" style={{ margin: 0 }}>Nothing added yet.</p> : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {items.map((i) => (
            <div key={i.id} style={{ borderTop: "1px solid #EFEDE7", padding: "8px 0", display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="sm"><span className="b">{i.by}</span> {i.verb}{" "}
                {i.schoolId ? <Link href={`${base}/school/${i.schoolId}`} className="b">{i.school}</Link> : <span className="b">{i.school}</span>}
                {i.city ? <span className="muted"> · {i.city}</span> : null}</span>
              {i.person && <span className="xs">{i.person}{i.title ? `, ${i.title}` : ""}</span>}
              <span className="xs muted">{fmt(i.at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** One school: details, every person to contact, notes — add, fix and remove. */
export async function SchoolView({ base, id, saved }: { base: string; id: string; saved?: string }) {
  const d = await schoolDetail(id);
  if (!d) return <div className="card"><p className="b" style={{ margin: 0 }}>That school isn&apos;t in the Hub anymore.</p><Link href={base}>Back to schools</Link></div>;
  const { school: s, contacts, notes } = d;
  const savedMsg: Record<string, string> = { added: "School saved.", person: "Person saved.", ready: `${s.name} is ready to contact — a full counselor contact is on file.`, removed: "Person removed.", note: "Note added." };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Link href={base} className="sm">← All schools</Link>
      {saved && savedMsg[saved] && <p className="ok" role="status" style={{ margin: 0 }}>{savedMsg[saved]}</p>}
      <div className="banner">
        <div className="k">{kindLabel(s.kind).toUpperCase()}{s.district ? ` · ${s.district.toUpperCase()}` : ""}</div>
        <h2>{s.name}</h2>
        <div>{[s.street, s.city && `${s.city}, ${s.state}`, s.zip].filter(Boolean).join(" · ")}</div>
        <div className="row" style={{ marginTop: 8 }}>
          <span className={tone(s.status)}>{STATUS_LABEL[s.status] ?? s.status}</span>
          {s.phone && <a href={tel(s.phone)} style={{ color: "#fff" }}>{s.phone}</a>}
          {s.website && <a href={s.website} target="_blank" rel="noreferrer" style={{ color: "#B9D3C2" }}>Website</a>}
        </div>
      </div>
      {s.status === "ready" && <p className="ok" style={{ margin: 0 }}>Ready to contact{s.readyAt ? ` since ${fmt(s.readyAt)}` : ""}.</p>}

      <div className="card">
        <h3>People to contact ({contacts.length})</h3>
        {!contacts.length && <p className="muted" style={{ margin: 0 }}>No one added yet. Add the counselor below.</p>}
        {contacts.map((c, i) => {
          const miss = missingFor(c);
          return (
            <div key={c.id} style={{ border: "1px solid #E6E1D8", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="row" style={{ justifyContent: "space-between" }}>
                <span className="xs b muted">{i === 0 ? "MAIN CONTACT" : i === 1 ? "SECOND POINT OF CONTACT" : `CONTACT ${i + 1}`}</span>
                <span className={miss.length ? "pill warn" : "pill good"}>{miss.length ? "Missing info" : "Complete"}</span>
              </span>
              <span className="b">{c.name || <span className="na">No name yet</span>}{c.title ? <span className="muted" style={{ fontWeight: 400 }}> · {c.title}</span> : null}</span>
              <dl className="kv">
                <dt>Phone</dt><dd>{c.phone ? <a href={tel(c.phone)}>{c.phone}</a> : <span className="na">—</span>}{c.phoneExt ? ` ext. ${c.phoneExt}` : ""}</dd>
                <dt>Email</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : <span className="na">—</span>}</dd>
                <dt>In the office</dt><dd>{officeLine(c) || <span className="na">—</span>}</dd>
                {c.bestTime && <><dt>Best time</dt><dd>{c.bestTime}</dd></>}
                <dt>Interest</dt><dd>{INTEREST.find((x) => x.id === c.interest)?.label ?? "Not asked yet"}</dd>
                {c.notes && <><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{c.notes}</dd></>}
              </dl>
              {miss.length > 0 && <span className="xs muted">Still need: {miss.join(", ")}</span>}
              {c.updatedByName && <span className="xs muted">Last updated by {c.updatedByName} · {fmt(c.updatedAt)}</span>}
              <details className="sec"><summary>Edit this person</summary><div style={{ paddingTop: 8 }}><ContactForm schoolId={s.id} c={c} label="Save changes" /></div></details>
              <div className="row">
                {i > 0 && <form action={moveContactUp}><input type="hidden" name="schoolId" value={s.id} /><input type="hidden" name="contactId" value={c.id} /><button className="btn ghost sm" type="submit">{i === 1 ? "Make main contact" : "Move up"}</button></form>}
                <form action={deleteContact}><input type="hidden" name="schoolId" value={s.id} /><input type="hidden" name="contactId" value={c.id} /><HubConfirm label="Remove this person" ask="Remove them?" /></form>
              </div>
            </div>
          );
        })}
        <details className="sec" open={!contacts.length}>
          <summary>{contacts.length ? "+ Add another person (second point of contact, anyone else)" : "+ Add the counselor"}</summary>
          <div style={{ paddingTop: 8 }}><ContactForm schoolId={s.id} label="Add this person" /></div>
        </details>
      </div>

      <div className="card" id="notes">
        <h3>Notes ({notes.length})</h3>
        <NoteForm schoolId={s.id} />
        {notes.map((n) => (
          <div key={n.id} style={{ borderTop: "1px solid #EFEDE7", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ whiteSpace: "pre-wrap" }}>{n.body}</span>
            <span className="row xs muted" style={{ justifyContent: "space-between" }}>
              <span>{n.authorName} · {fmt(n.createdAt)}</span>
              <form action={deleteNote}><input type="hidden" name="schoolId" value={s.id} /><input type="hidden" name="noteId" value={n.id} /><HubConfirm label="Delete" ask="Delete note?" /></form>
            </span>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>School details</h3>
        <details className="sec"><summary>Edit the school&apos;s name, address or phone</summary><div style={{ paddingTop: 8 }}><EditSchoolForm s={s} /></div></details>
        <p className="xs muted" style={{ margin: 0 }}>Added by {s.addedByName ?? "—"} · {fmt(s.createdAt)}{s.updatedByName ? ` · last change by ${s.updatedByName} · ${fmt(s.updatedAt)}` : ""}</p>
        <div className="row">
          <form action={setSchoolInterest}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value={s.status === "not_interested" ? "reopen" : "not_interested"} />
            <button className="btn ghost sm" type="submit">{s.status === "not_interested" ? "They're interested again" : "Mark school not interested"}</button></form>
          <form action={deleteSchool}><input type="hidden" name="id" value={s.id} /><HubConfirm label="Delete this school" ask="Delete the school, its people and notes?" /></form>
        </div>
      </div>
    </div>
  );
}

/** The suggestion box — everyone can add; owners (manage) mark planned/done or remove. */
export async function SuggestionBox({ manage = false }: { manage?: boolean }) {
  const rows = await listSuggestions();
  return (
    <div className="card">
      <h3>Suggestion box</h3>
      <p className="sm muted" style={{ margin: 0 }}>Ideas for what the Counselors Outreach Corner still needs. Add yours — the owners read every one.</p>
      <SuggestionForm />
      {rows.map((r) => (
        <div key={r.id} style={{ borderTop: "1px solid #EFEDE7", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="row" style={{ justifyContent: "space-between", gap: 6 }}>
            <span className="xs muted">{r.fromName} · {fmt(r.createdAt)}</span>
            <span className={r.status === "done" ? "pill good" : r.status === "planned" ? "pill warn" : "pill"}>{SUGGESTION_STATUS[r.status] ?? r.status}</span>
          </span>
          <span style={{ whiteSpace: "pre-wrap" }}>{r.body}</span>
          {manage && (
            <div className="row">
              {(["planned", "done", "dismissed", "open"] as const).filter((s) => s !== r.status).map((s) => (
                <form key={s} action={setSuggestion}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={s} /><button className="btn ghost sm" type="submit">{SUGGESTION_STATUS[s]}</button></form>
              ))}
              <form action={setSuggestion}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="delete" /><HubConfirm label="Delete" ask="Delete this idea?" /></form>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
