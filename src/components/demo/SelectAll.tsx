"use client";
/** Ticks or unticks every row checkbox (name="ids") in the same form. */
export function SelectAll() {
  return (
    <input type="checkbox" aria-label="Select all" onChange={(e) => {
      const form = e.currentTarget.form;
      form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((c) => { c.checked = e.currentTarget.checked; });
    }} />
  );
}
