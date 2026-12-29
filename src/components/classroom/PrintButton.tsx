"use client";
/** Print / save as PDF (the browser's print dialog has "Save as PDF"). */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} style={{ padding: "8px 14px", borderRadius: 10, border: "1px solid #bbb", background: "#f5f3ef", cursor: "pointer", fontSize: 13 }}>{label}</button>;
}
