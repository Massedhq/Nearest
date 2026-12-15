"use client";
/** Tick/untick every checkbox named `name` inside the form this sits in. */
export function SelectAll({ name = "ids" }: { name?: string }) {
  return <input type="checkbox" aria-label="Select all" onChange={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`).forEach((b) => (b.checked = e.currentTarget.checked))} />;
}
