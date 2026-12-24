import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, modelCalls, professionalProfiles } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { AdminCallFit } from "@/components/AdminCallFit";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import { requireAdmin } from "@/lib/admin";
import { callPhotos } from "@/lib/model-calls";
import { fmtDate } from "@/lib/time";

export const metadata = { title: "Model Call photos" };
export const dynamic = "force-dynamic";

/** Fix how a professional's Model Call photos sit on the card (2026-12-23, owner) — same editor and look the pro has. */
export default async function CallPhotos({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [p] = await db.select({ name: professionalProfiles.businessName }).from(professionalProfiles).where(eq(professionalProfiles.userId, id)).limit(1);
  if (!p) notFound();
  const calls = (await db.select().from(modelCalls).where(eq(modelCalls.userId, id)).orderBy(desc(modelCalls.createdAt)).limit(30)).filter((c) => callPhotos(c).length);
  return (
    <>
      <AdminHead eyebrow={p.name ?? "Professional"} title="Model Call photos" />
      <p className="small muted">Fix how each photo sits on the card. Photos stay locked until you tap Move this photo, and they can never slide off and leave a gap.</p>
      <Link className="link small" href={`/admin/professionals/${id}`}>← Back to the account</Link>
      {calls.length === 0 && <p className="small muted">No Model Calls with photos.</p>}
      {calls.map((c) => (
        <div key={c.id} className="acols even">
          <div className="card" style={{ gap: 10 }}>
            <span className="eyebrow">{c.serviceName} · {c.status} · {fmtDate(c.startsAt, { month: "short", day: "numeric" })}</span>
            <AdminCallFit callId={c.id} proId={id} photos={callPhotos(c)} fits={c.photoFit ?? null} />
          </div>
          <div className="card" style={{ gap: 8, alignSelf: "flex-start" }}>
            <span className="eyebrow">What models see now</span>
            <ModelCallGallery photos={callPhotos(c)} video={c.videoUrl} fits={c.photoFit} alt={c.serviceName} />
          </div>
        </div>
      ))}
    </>
  );
}
