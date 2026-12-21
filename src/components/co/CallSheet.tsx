"use client";
import { useActionState, useState } from "react";
import type { SheetState } from "@/app/admin/co-actions";

type Upload = (p: SheetState, f: FormData) => Promise<SheetState>;
type LinkAction = (id: string, fresh?: boolean) => Promise<{ link?: string; error?: string }>;

/** Upload a filled-in call sheet → call reports. Used on the admin employee page AND the caller's private link page. */
export function SheetUpload({ fields, upload, label = "Upload finished call sheet" }: { fields: Record<string, string>; upload: Upload; label?: string }) {
  const [state, run, pending] = useActionState<SheetState, FormData>(upload, {});
  const r = state.result;
  return (
    <div className="col g8">
      <form action={run} className="col g8">
        {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label className="col g4 xs">Filled-in call sheet (.xlsx)<input className="field" type="file" name="file" accept=".xlsx,.csv" required /></label>
        {state.error && <p className="err" role="alert">{state.error}</p>}
        <button className="btn sm" type="submit" disabled={pending}>{pending ? "Reading the sheet…" : label}</button>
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
    </div>
  );
}

/** Admin employee page: their private auto-updating link, a one-off download, and the upload. */
export function CallSheet({ id, first, count, upload, linkAction }: { id: string; first: string; count: number; upload: Upload; linkAction: LinkAction }) {
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const get = async (fresh = false) => {
    setBusy(true); setMsg(null);
    const r = await linkAction(id, fresh);
    setBusy(false);
    if (r.error) setMsg(r.error); else { setLink(r.link ?? null); if (fresh) setMsg("New link made. The old link no longer works."); }
  };
  const message = link ? `Hi ${first}, here is your Nearest call sheet link: ${link}\nOpen it any time to download your latest list — new businesses we assign you are added automatically. When you finish calling, upload your filled-in sheet on the same page. Please keep this link private.` : "";
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); setMsg(`${what} copied.`); } catch { setMsg("Couldn't copy — press and hold to copy it."); } };
  return (
    <section className="card col g8" id="call-sheet">
      <span className="b">Call sheet (for callers who work from a spreadsheet)</span>
      <span className="xs muted">Send {first} their private call sheet link once. Every time they open it, the Excel sheet is made from the {count} business{count === 1 ? "" : "es"} assigned to them right now — anything you assign later is added automatically, so you never send a new file. They upload the filled-in sheet on the same page and every row is saved as a call report. Uploading the same rows twice saves them once.</span>
      {!link ? <button className="btn sm" type="button" disabled={busy} onClick={() => get(false)}>{busy ? "Getting the link…" : "Show their call sheet link"}</button> : (
        <div className="col g8">
          <code className="xs" style={{ overflowWrap: "anywhere" }}>{link}</code>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn sm" type="button" onClick={() => copy(link, "Link")}>Copy link</button>
            <button className="btn ghost sm" type="button" onClick={() => copy(message, "Message")}>Copy message</button>
            {typeof navigator !== "undefined" && "share" in navigator && <button className="btn ghost sm" type="button" onClick={() => navigator.share({ text: message }).catch(() => {})}>Send it</button>}
            <button className="link xs" type="button" disabled={busy} onClick={() => get(true)}>Make a new link (stops the old one)</button>
          </div>
        </div>
      )}
      {msg && <span className="xs" role="status">{msg}</span>}
      <details className="col g8">
        <summary className="xs b">Download or upload it yourself</summary>
        <div className="col g8" style={{ marginTop: 8 }}>
          <a className="btn ghost sm" href={`/api/admin/co/call-sheet/${id}`}>Download call sheet (Excel)</a>
          <SheetUpload fields={{ id }} upload={upload} />
        </div>
      </details>
    </section>
  );
}
