import { DAYS_LIST, INTEREST_LIST, TITLES } from "./options";

type C = { name?: string | null; title?: string | null; phone?: string | null; phoneExt?: string | null; email?: string | null; days?: string[]; hoursFrom?: string | null; hoursTo?: string | null; bestTime?: string | null; interest?: string | null; notes?: string | null };

/** The person's details: who they are, how to reach them, and when they're in the office. */
export function ContactFields({ c = {}, idp = "c" }: { c?: C; idp?: string }) {
  const days = c.days ?? [];
  return (
    <div className="col" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="sub">
        <label className="f">Name<input type="text" name="cname" defaultValue={c.name ?? ""} placeholder="Ms. Jordan Smith" autoComplete="off" /></label>
        <label className="f">Title<input type="text" name="title" defaultValue={c.title ?? ""} list={`${idp}-titles`} placeholder="Counselor" autoComplete="off" />
          <datalist id={`${idp}-titles`}>{TITLES.map((x) => <option key={x} value={x} />)}</datalist></label>
        <label className="f">Phone<input type="tel" name="cphone" defaultValue={c.phone ?? ""} placeholder="(972) 555-0100" autoComplete="off" /></label>
        <label className="f">Extension<input type="text" name="ext" defaultValue={c.phoneExt ?? ""} placeholder="1234" inputMode="numeric" autoComplete="off" /></label>
      </div>
      <label className="f">Email<input type="email" name="email" defaultValue={c.email ?? ""} placeholder="name@school.org" autoComplete="off" /></label>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sm b" style={{ marginBottom: 6 }}>Days they&apos;re in the office</legend>
        <div className="row" style={{ gap: 6 }}>
          {DAYS_LIST.map((d) => (
            <label key={d} className="opt" style={{ padding: "6px 10px" }}><input type="checkbox" name="days" value={d} defaultChecked={days.includes(d)} /> {d}</label>
          ))}
        </div>
      </fieldset>
      <div className="sub">
        <label className="f">In the office from<input type="time" name="from" defaultValue={c.hoursFrom ?? ""} /></label>
        <label className="f">Until<input type="time" name="to" defaultValue={c.hoursTo ?? ""} /></label>
      </div>
      <label className="f">Best time to reach them (optional)<input type="text" name="best" defaultValue={c.bestTime ?? ""} placeholder="After 2 PM, not during lunch" autoComplete="off" /></label>
      <label className="f">Interest
        <select name="interest" defaultValue={c.interest ?? "unknown"}>{INTEREST_LIST.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
      </label>
      <label className="f">Notes about this person (optional)<textarea name="cnotes" defaultValue={c.notes ?? ""} style={{ minHeight: 70 }} placeholder="Prefers email. Covers seniors A–L." /></label>
    </div>
  );
}
