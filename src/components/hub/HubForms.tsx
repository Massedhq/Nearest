"use client";
import { ActionForm } from "@/components/ActionForm";
import { saveSchool, saveContact, addNote, addSuggestion } from "@/app/hub/actions";
import { ContactFields } from "./ContactFields";
import { KINDS } from "./options";
import { US_STATES } from "@/lib/markets";

type School = { id?: string; kind?: string; name?: string; district?: string | null; street?: string | null; city?: string | null; state?: string; zip?: string | null; phone?: string | null; website?: string | null };

function SchoolFields({ s = {} }: { s?: School }) {
  return (
    <>
      <div className="sub">
        <label className="f">Type of school
          <select name="kind" defaultValue={s.kind ?? "high_school"}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
        </label>
        <label className="f">School name<input type="text" name="name" required defaultValue={s.name ?? ""} placeholder="Lewisville High School" autoComplete="off" /></label>
      </div>
      <label className="f">District or college system (optional)<input type="text" name="district" defaultValue={s.district ?? ""} placeholder="Lewisville ISD" autoComplete="off" /></label>
      <label className="f">Street address<input type="text" name="street" defaultValue={s.street ?? ""} placeholder="1098 W Main St" autoComplete="off" /></label>
      <div className="sub">
        <label className="f">City<input type="text" name="city" required defaultValue={s.city ?? ""} placeholder="Lewisville" autoComplete="off" /></label>
        <label className="f">State<select name="state" defaultValue={s.state ?? "TX"}>{US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
        <label className="f">ZIP<input type="text" name="zip" defaultValue={s.zip ?? ""} inputMode="numeric" autoComplete="off" /></label>
        <label className="f">School main phone<input type="tel" name="phone" defaultValue={s.phone ?? ""} autoComplete="off" /></label>
      </div>
      <label className="f">Website (optional)<input type="text" name="website" defaultValue={s.website ?? ""} placeholder="lhs.lisd.net" autoComplete="off" /></label>
    </>
  );
}

/** Add a school + its counselor in one go. */
export function NewSchoolForm() {
  return (
    <ActionForm action={saveSchool} submitLabel="Save school" className="card">
      <h3>The school</h3>
      <SchoolFields />
      <h3 style={{ marginTop: 8 }}>The counselor</h3>
      <p className="sm muted" style={{ margin: 0 }}>Fill in what you have — you can add more people (a second point of contact, anyone else) after saving.</p>
      <ContactFields idp="new" />
    </ActionForm>
  );
}

export function EditSchoolForm({ s }: { s: School & { id: string } }) {
  return (
    <ActionForm action={saveSchool} submitLabel="Save school details" className="col" buttonClass="btn sm">
      <input type="hidden" name="id" value={s.id} />
      <SchoolFields s={s} />
    </ActionForm>
  );
}

type Contact = Parameters<typeof ContactFields>[0]["c"] & { id?: string };
export function ContactForm({ schoolId, c, label }: { schoolId: string; c?: Contact; label: string }) {
  return (
    <ActionForm action={saveContact} submitLabel={label} className="col" buttonClass="btn sm">
      <input type="hidden" name="schoolId" value={schoolId} />
      {c?.id && <input type="hidden" name="contactId" value={c.id} />}
      <ContactFields c={c} idp={c?.id ?? "add"} />
    </ActionForm>
  );
}

export function NoteForm({ schoolId }: { schoolId: string }) {
  return (
    <ActionForm action={addNote} submitLabel="Add note" className="col" buttonClass="btn sm">
      <input type="hidden" name="schoolId" value={schoolId} />
      <label className="f">Add a note<textarea name="body" required style={{ minHeight: 70 }} placeholder="We also spoke with Mr. Lee in the front office — he said Ms. Smith is in on Tuesdays." /></label>
    </ActionForm>
  );
}

export function SuggestionForm() {
  return (
    <ActionForm action={addSuggestion} submitLabel="Send my idea" className="col" buttonClass="btn sm">
      <label className="f">What else would help us here?<textarea name="body" required style={{ minHeight: 80 }} placeholder="An extra box for…" /></label>
    </ActionForm>
  );
}
