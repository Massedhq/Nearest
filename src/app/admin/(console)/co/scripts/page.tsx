import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, coScripts, coScriptVersions } from "@/db";
import { coPage } from "@/lib/co/page";
import { CoShell } from "@/components/co/CoShell";
import { ActionForm } from "@/components/ActionForm";
import { saveScript, scriptAction } from "@/app/admin/co-actions";
import { SCRIPT_SECTIONS } from "@/lib/co/constants";

export const metadata = { title: "Campaign Scripts" };
export const dynamic = "force-dynamic";

export default async function Scripts({ searchParams }: { searchParams: Promise<{ s?: string; new?: string }> }) {
  const { campaign: c, campaigns } = await coPage();
  const sp = await searchParams;
  const all = await db.select().from(coScripts).orderBy(desc(coScripts.updatedAt));
  const s = sp.new ? null : all.find((x) => x.id === sp.s) ?? all.find((x) => x.id === c.scriptId) ?? all[0] ?? null;
  const versions = s ? await db.select().from(coScriptVersions).where(eq(coScriptVersions.scriptId, s.id)).orderBy(desc(coScriptVersions.version)) : [];
  const tx = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  return (
    <CoShell active="scripts" title="Campaign Scripts" campaign={c} campaigns={campaigns} back="/admin/co/scripts">
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {all.map((x) => <Link key={x.id} className={`chip${s?.id === x.id ? " on" : ""}`} href={`/admin/co/scripts?s=${x.id}`}>{x.title} · {x.status}{c.scriptId === x.id ? " · in use" : ""}</Link>)}
        <Link className={`chip${!s ? " on" : ""}`} href="/admin/co/scripts?new=1">+ New script</Link>
      </div>
      <p className="xs muted" style={{ margin: 0 }}>Callers always see the published version of the campaign&apos;s script. Saving here changes the draft only; publish to send it out. Every published version is kept, and each call report records which version the caller had open. Write [Your Name] where the caller says their own name.</p>
      {s && (
        <section className="card col g8">
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <form action={scriptAction} className="row" style={{ gap: 6 }}>
              <input type="hidden" name="id" value={s.id} /><input type="hidden" name="act" value="publish" /><input type="hidden" name="campaignId" value={c.id} />
              <input className="field" name="note" placeholder="What changed (optional)" style={{ minWidth: 220 }} />
              <label className="xs row" style={{ gap: 4 }}><input type="checkbox" name="useForCampaign" value="1" defaultChecked={c.scriptId === s.id} /> Use for {c.name}</label>
              <button className="btn sm">Publish this draft</button>
            </form>
            {s.status !== "archived" && <form action={scriptAction}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="act" value="archive" /><button className="btn ghost sm">Archive</button></form>}
          </div>
        </section>
      )}
      <section className="card col g8">
        <span className="b">{s ? `Edit draft — ${s.title}` : "New script"}</span>
        <ActionForm action={saveScript} submitLabel={s ? "Save draft" : "Create script"}>
          {s && <input type="hidden" name="id" value={s.id} />}
          <input type="hidden" name="campaignId" value={c.id} />
          <label className="col g4 xs">Title<input className="field" name="title" defaultValue={s?.title ?? ""} required /></label>
          {SCRIPT_SECTIONS.map((x) => <label key={x.key} className="col g4 xs">{x.label}<textarea className="field" name={`s_${x.key}`} rows={x.key === "intro" || x.key === "faq" || x.key === "objections" ? 8 : 4} defaultValue={s?.sections[x.key] ?? ""} /></label>)}
          <label className="col g4 xs">Or upload the script (.txt, .docx or .pdf — its text is added to the opening section so you can split it up)<input className="field" type="file" name="file" accept=".txt,.docx,.pdf" /></label>
        </ActionForm>
      </section>
      {versions.length > 0 && s && (
        <section className="card col g8"><span className="b">Published versions</span>
          {versions.map((v) => (
            <div key={v.id} className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <span className="xs">Version {v.version} · {tx(v.publishedAt)}{v.id === s.publishedVersionId ? " · live" : ""}{v.note ? ` — ${v.note}` : ""}</span>
              <form action={scriptAction}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="act" value="restore" /><input type="hidden" name="versionId" value={v.id} /><button className="btn ghost sm">Copy into draft</button></form>
            </div>
          ))}
        </section>
      )}
    </CoShell>
  );
}
