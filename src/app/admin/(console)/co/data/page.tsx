import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, coImports } from "@/db";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { uploadImport } from "@/app/admin/co-actions";
import { EXPORTS } from "@/lib/co/exports";
import { IMPORT_FIELDS } from "@/lib/co/constants";

export const metadata = { title: "Import / Export" };
export const dynamic = "force-dynamic";

export default async function Data() {
  const { campaign: c, campaigns } = await coPage();
  const imports = await db.select({ id: coImports.id, fileName: coImports.fileName, status: coImports.status, summary: coImports.summary, createdAt: coImports.createdAt, importedAt: coImports.importedAt, errors: coImports.errors })
    .from(coImports).where(eq(coImports.campaignId, c.id)).orderBy(desc(coImports.createdAt)).limit(50);
  const tx = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
  return (
    <CoShell active="data" title="Import / Export" campaign={c} campaigns={campaigns} back="/admin/co/data">
      <section className="card col g8">
        <span className="b">Import businesses into {c.name}</span>
        <p className="xs muted" style={{ margin: 0 }}>Upload a CSV (in Excel or Google Sheets: File → Download → CSV). Next you&apos;ll match the columns and see a preview — nothing is saved until you confirm. Businesses already in the campaign are never changed, and duplicates are skipped. Columns Nearest understands: {IMPORT_FIELDS.map((f) => f.label).join(", ")}.</p>
        <ActionForm action={uploadImport} submitLabel="Upload and preview">
          <input type="hidden" name="campaignId" value={c.id} />
          <input className="field" type="file" name="file" accept=".csv,text/csv" required />
        </ActionForm>
      </section>
      <section className="card col g8">
        <span className="b">Import history</span>
        <div style={{ overflowX: "auto" }}><table className="tbl"><thead><tr><th>File</th><th>Uploaded</th><th>Status</th><th>Rows</th><th>Imported</th><th>Duplicates</th><th>Invalid</th><th /></tr></thead><tbody>
          {imports.map((i) => (
            <tr key={i.id}>
              <td>{i.status === "preview" ? <Link className="link" href={`/admin/co/data/import/${i.id}`}>{i.fileName}</Link> : i.fileName}</td>
              <td className="xs">{tx(i.createdAt)}</td>
              <td><span className={`tag ${i.status === "imported" ? "ok" : ""}`}>{i.status === "preview" ? "Waiting for you" : i.status === "imported" ? `Imported ${tx(i.importedAt)}` : "Cancelled"}</span></td>
              <td>{i.summary?.total ?? "—"}</td><td>{i.summary?.imported ?? "—"}</td><td>{i.summary?.duplicates ?? "—"}</td><td>{i.summary?.invalid ?? "—"}</td>
              <td>{i.errors.length > 0 && <a className="link xs" href={`/api/admin/co/import-errors/${i.id}`}>Error report</a>}</td>
            </tr>
          ))}
          {!imports.length && <tr><td colSpan={8} className="muted">No imports yet.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="card col g8">
        <span className="b">Exports (CSV)</span>
        <p className="xs muted" style={{ margin: 0 }}>Each opens in Excel or Google Sheets. Filtered lists are on their own pages (the download there keeps your filters). Exports are admin-only and logged.</p>
        <div className="grid3">{Object.entries(EXPORTS).filter(([k]) => k !== "employee").map(([k, l]) => <a key={k} className="link small" href={`/api/admin/co/export?type=${k}`}>{l}</a>)}</div>
      </section>
    </CoShell>
  );
}
