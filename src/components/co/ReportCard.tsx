import { OUTCOMES, POSITIONS, VERIFY, PLACEMENT, PROMO_ANSWER } from "@/lib/co/constants";

type R = {
  reportNo: string; employeeName: string; calledAt: Date; submittedAt: Date; outcome: string; verifyStatus: string; contactName: string | null; contactPosition: string | null;
  placement: string; promo: string; notes: string | null; callbackAt: Date | null; durationMin: number | null; skipped: boolean; storeHours: string | null;
  placementDetails?: Record<string, string> | null; promoDetails?: Record<string, string> | null;
};
const tx = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
/** One saved call report (admin view). Every report is kept — nothing is overwritten. */
export function ReportCard({ r }: { r: R }) {
  const extra = (o?: Record<string, string> | null) => Object.entries(o ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(" · ");
  return (
    <div className="col g4" style={{ borderTop: "1px solid #242427", paddingTop: 8 }}>
      <span className="small"><b>{OUTCOMES[r.outcome] ?? r.outcome}</b>{r.skipped ? " (skipped)" : ""} · {r.reportNo}</span>
      <span className="xs muted">{r.employeeName} · called {tx(r.calledAt)} Texas Central Time{r.durationMin ? ` · about ${r.durationMin} min (employee-reported)` : ""}</span>
      <span className="xs">Location: {VERIFY[r.verifyStatus] ?? r.verifyStatus}{r.storeHours ? ` · Hours: ${r.storeHours}` : ""}</span>
      {(r.contactName || r.contactPosition) && <span className="xs">Spoke with: {r.contactName ?? "—"}{r.contactPosition ? ` (${POSITIONS[r.contactPosition] ?? r.contactPosition})` : ""}</span>}
      <span className="xs">Materials: {PLACEMENT[r.placement] ?? r.placement}{extra(r.placementDetails) ? ` — ${extra(r.placementDetails)}` : ""}</span>
      <span className="xs">Promotion: {PROMO_ANSWER[r.promo] ?? r.promo}{extra(r.promoDetails) ? ` — ${extra(r.promoDetails)}` : ""}</span>
      {r.callbackAt && <span className="xs">Call back: {tx(r.callbackAt)} Texas Central Time</span>}
      {r.notes && <span className="xs" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>Notes: {r.notes}</span>}
    </div>
  );
}
