"use client";
import { useActionState } from "react";
import type { SheetState } from "@/app/admin/co-actions";

type Upload = (p: SheetState, f: FormData) => Promise<SheetState>;

/** Spreadsheet callers: download their Excel call sheet, upload it back filled in → call reports. */
export function CallSheet({ id, first, count, upload }: { id: string; first: string; count: number; upload: Upload }) {
  const [state, run, pending] = useActionState<SheetState, FormData>(upload, {});
  const r = state.result;
  return (
    <section className="card col g8" id="call-sheet">
      <span className="b">Call sheet (for callers who work from a spreadsheet)</span>
      <span className="xs muted">For outside callers who don&apos;t sign in. The Excel file has the {count} businesses assigned to {first} in Nearest, with drop-downs for every answer. {first} fills in the yellow columns and sends it back; upload it here and every filled-in row is saved as a call report — follow-ups, confirmations and promotion permissions included. Uploading the same rows twice saves them once.</span>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <a className="btn sm" href={`/api/admin/co/call-sheet/${id}`}>Download call sheet (Excel)</a>
      </div>
      <form action={run} className="col g8">
        <input type="hidden" name="id" value={id} />
        <label className="col g4 xs">Filled-in call sheet (.xlsx)<input className="field" type="file" name="file" accept=".xlsx,.csv" required /></label>
        {state.error && <p className="err" role="alert">{state.error}</p>}
        <button className="btn ghost sm" type="submit" disabled={pending}>{pending ? "Reading the sheet…" : "Upload finished call sheet"}</button>
      </form>
      {r && <div className="col g8" role="status">
        <p className="okmsg">{r.saved} call report{r.saved === 1 ? "" : "s"} saved{r.already ? ` · ${r.already} already saved before` : ""}{r.notCalled ? ` · ${r.notCalled} row${r.notCalled === 1 ? "" : "s"} not called yet (skipped)` : ""}.</p>
        {r.problems.length > 0 && <>
          <span className="b small">{r.problems.length} row{r.problems.length === 1 ? "" : "s"} not saved — fix these in the sheet and upload it again</span>
          <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Row</th><th>Business</th><th>What to fix</th></tr></thead><tbody>
            {r.problems.map((p, i) => <tr key={i}><td>{p.line}</td><td>{p.name || "—"}</td><td className="xs">{p.reason}</td></tr>)}
          </tbody></table></div>
        </>}
      </div>}
    </section>
  );
}
