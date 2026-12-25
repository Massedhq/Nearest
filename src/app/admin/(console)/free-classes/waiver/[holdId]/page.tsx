import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, classHolds, users } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { logActivity } from "@/lib/log";
import { waiverFor, seriesById, dayLabel } from "@/lib/class-series";
import { WAIVER_SECTIONS, WAIVER_DRAFT_NOTE } from "@/lib/class-waiver";
import { fmtTime } from "@/lib/time";

export const metadata = { title: "Class waiver" };
export const dynamic = "force-dynamic";

const yn = (v: boolean | null) => (v === null ? "—" : v ? "Yes" : "No");

/** Main owner: one model's completed waiver (logged when opened). */
export default async function WaiverView({ params }: { params: Promise<{ holdId: string }> }) {
  const { user } = await requireMainOwner({ page: true });
  const { holdId } = await params;
  const h = /^[0-9a-f-]{36}$/.test(holdId) ? await db.query.classHolds.findFirst({ where: eq(classHolds.id, holdId) }) : null;
  if (!h) notFound();
  const [w, s, u] = await Promise.all([waiverFor(h.id), seriesById(h.seriesId), db.query.users.findFirst({ where: eq(users.id, h.userId) })]);
  if (!w || !s) notFound();
  await logActivity({ actorUserId: user.id, action: "free_class.waiver_viewed", targetType: "class_hold", targetId: h.id });
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="row between small" style={{ gap: 12, borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 6 }}><span className="muted">{k}</span><span style={{ textAlign: "right" }}>{v}</span></div>;
  return (
    <>
      <AdminHead eyebrow={s.title} title={`Waiver — ${u?.firstName ?? ""} ${u?.lastName ?? ""}`} />
      <Link className="link small" href={`/admin/free-classes/${s.id}?date=${h.dateId}#roster`}>← Back to the roster</Link>
      <div className="card" style={{ gap: 6 }}>
        <Row k="Status" v={w.signedAt ? `Signed ${dayLabel(w.signedAt)} at ${fmtTime(w.signedAt)}` : "Not signed yet"} />
        <Row k="Signed by" v={w.signer === "guardian" ? `${w.signerName ?? "—"} (${w.relationship ?? "parent/guardian"})` : `${w.signerName ?? "—"} (the model)`} />
        <Row k="Signer phone / email" v={`${w.signerPhone || "—"} · ${w.signerEmail || "—"}`} />
        <Row k={WAIVER_SECTIONS.service.title} v={w.serviceConsent ? "Agreed" : "—"} />
        <Row k={WAIVER_SECTIONS.participation.title} v={w.participationAck ? "Acknowledged" : "—"} />
        <Row k="Allergies or sensitivities" v={w.hasAllergies === null ? "—" : w.hasAllergies ? w.allergies || "Yes" : "None"} />
        <Row k={WAIVER_SECTIONS.media.photo} v={yn(w.photoOk)} />
        <Row k={WAIVER_SECTIONS.media.video} v={yn(w.videoOk)} />
        <Row k="Promotional use" v={yn(w.promoOk)} />
        <Row k="Typed signature" v={w.signature ?? "—"} />
        <Row k="IP / device" v={`${w.ip ?? "—"} · ${(w.userAgent ?? "—").slice(0, 60)}`} />
        <Row k="Waiver version" v={w.version ?? "—"} />
      </div>
      <span className="xs muted">{WAIVER_DRAFT_NOTE}</span>
    </>
  );
}
