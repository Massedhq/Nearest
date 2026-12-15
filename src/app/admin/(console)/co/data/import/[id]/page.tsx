import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, coImports } from "@/db";
import { coPage } from "@/lib/co/page";
import { analyze } from "@/lib/co/import";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveMapping, confirmImport, cancelImport } from "@/app/admin/co-actions";
import { IMPORT_FIELDS } from "@/lib/co/constants";

export const metadata = { title: "Import preview" };
export const dynamic = "force-dynamic";

export default async function ImportPreview({ params }: { params: Promise<{ id: string }> }) {
  const { campaign, campaigns } = await coPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const imp = await db.query.coImports.findFirst({ where: eq(coImports.id, id) });
  if (!imp) notFound();
  if (imp.status !== "preview") {
    const s = imp.summary ?? {};
    return (
      <CoShell active="data" title="Import finished" campaign={campaign} campaigns={campaigns} back="/admin/co/data">
        <section className="card col g8">
          <span className="b">{imp.fileName} — {imp.status === "imported" ? "imported" : "cancelled"}</span>
          {imp.status === "imported" && <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))" }}>
            {([["Rows in file", s.total], ["Imported", s.imported], ["Duplicates skipped", s.duplicates], ["Invalid skipped", s.invalid], ["No telephone", s.missingPhone], ["No street address", s.missingAddress], ["Ready to assign", s.available]] as [string, number | undefined][]).map(([l, n]) => <div key={l} className="card" style={{ gap: 4 }}><span className="xs muted">{l}</span><span className="stat">{n ?? 0}</span></div>)}
          </div>}
          <div className="row" style={{ gap: 12 }}>{imp.errors.length > 0 && <a className="link small" href={`/api/admin/co/import-errors/${imp.id}`}>Download the error report</a>}<Link className="link small" href="/admin/co/businesses">Open the Business Directory →</Link><Link className="link small" href="/admin/co/assignments">Assign them →</Link></div>
        </section>
      </CoShell>
    );
  }
  const { rows, summary } = await analyze(imp.campaignId, imp.rows, imp.mapping);
  const shown = [...rows.filter((r) => r.verdict !== "ok"), ...rows.filter((r) => r.verdict === "ok")].slice(0, 200);
  return (
    <CoShell active="data" title="Import preview" campaign={campaign} campaigns={campaigns} back="/admin/co/data">
      <Link className="link xs" href="/admin/co/data">← Import / Export</Link>
      <section className="card col g8">
        <span className="b">1. Match the columns in {imp.fileName}</span>
        <ActionForm action={saveMapping} submitLabel="Update preview" buttonClass="btn ghost sm">
          <input type="hidden" name="id" value={imp.id} />
          <div className="grid3">{IMPORT_FIELDS.map((f) => (
            <label key={f.key} className="col g4 xs">{f.label}{f.required ? " *" : ""}
              <select className="field" name={`map_${f.key}`} defaultValue={imp.mapping[f.key] !== undefined ? String(imp.mapping[f.key]) : ""}>
                <option value="">— not in this file —</option>{imp.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select>
            </label>
          ))}</div>
        </ActionForm>
      </section>
      <section className="card col g8">
        <span className="b">2. Check what will happen</span>
        <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
          {([["Rows", summary.total], ["Will import", summary.imported], ["Duplicates (skipped)", summary.duplicates], ["Invalid (skipped)", summary.invalid], ["No telephone", summary.missingPhone], ["No street address", summary.missingAddress], ["Ready to assign", summary.available]] as [string, number][]).map(([l, n]) => <div key={l} className="card" style={{ gap: 4 }}><span className="xs muted">{l}</span><span className="stat">{n}</span></div>)}
        </div>
        <p className="xs muted" style={{ margin: 0 }}>Businesses without a telephone number are imported but never handed to a caller. ZIP codes are kept exactly as text (leading zeros stay). Problems and skipped rows come first below; showing {shown.length} of {rows.length}.</p>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>Row</th><th>Result</th><th>Business</th><th>Address</th><th>Phone</th><th>Notes</th></tr></thead><tbody>
          {shown.map((r) => (
            <tr key={r.line}>
              <td className="xs">{r.line}</td>
              <td><span className={`tag ${r.verdict === "ok" ? "ok" : r.verdict === "duplicate" ? "warn" : "bad"}`}>{r.verdict === "ok" ? "Import" : r.verdict === "duplicate" ? "Duplicate" : "Invalid"}</span></td>
              <td>{r.data.name || <span className="muted">—</span>}<div className="xs muted">{r.data.businessId ?? ""}</div></td>
              <td className="xs">{[r.data.street, r.data.suite, r.data.city, r.data.state, r.data.zip].filter(Boolean).join(", ")}</td>
              <td className="xs">{r.data.phone ?? ""}</td>
              <td className="xs">{r.problems.join(" · ")}</td>
            </tr>
          ))}
        </tbody></table></div>
      </section>
      <section className="card col g8">
        <span className="b">3. Confirm</span>
        <ActionForm action={confirmImport} submitLabel={`Import ${summary.imported} businesses`}><input type="hidden" name="id" value={imp.id} /></ActionForm>
        <form action={cancelImport}><input type="hidden" name="id" value={imp.id} /><button className="btn ghost sm">Cancel this import</button></form>
      </section>
    </CoShell>
  );
}
