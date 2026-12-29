import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { isMainOwner } from "@/lib/admin";
import { enrollmentDetail, getTerms, ACKS, MEDIA_TEXT, RISK_TITLE, shirtOf, listOf } from "@/lib/classroom";
import { PrintButton } from "@/components/classroom/PrintButton";
import { TZ } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Signed agreement — Nearest Classroom", robots: { index: false } };

const when = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("en-US", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }) : "—");

/** A signed Classroom agreement, printable. Only the person who signed it and the main owner can open it. */
export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const viewer = await getViewer();
  if (!viewer?.user) redirect(`/sign-in?redirect_url=${encodeURIComponent(`/classroom/agreement/${id}`)}`);
  const d = await enrollmentDetail(id);
  if (!d) notFound();
  const mine = d.e.userId === viewer.user.id;
  if (!mine && !(await isMainOwner(viewer.user.id))) notFound();
  const terms = await getTerms();
  const e = d.e;
  const prefs = (e.prefs ?? {}) as Record<string, string | string[]>;
  const row = (k: string, v: string | null | undefined) => <tr><td style={{ color: "#666", padding: "4px 12px 4px 0", verticalAlign: "top", whiteSpace: "nowrap" }}>{k}</td><td style={{ padding: "4px 0" }}>{v || "—"}</td></tr>;

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "32px 22px", background: "#fff", color: "#1b1a18", minHeight: "100svh" }}>
      <div className="noprint" style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, gap: 10 }}>
        <a href={mine ? (e.kind === "pro" ? "/pro/home#classroom" : "/account#classroom") : `/admin/classroom/${e.id}`} style={{ fontSize: 13, color: "#333" }}>← Back</a>
        <PrintButton />
      </div>
      <p style={{ fontSize: 12, letterSpacing: ".12em", textTransform: "uppercase", color: "#666", margin: 0 }}>Nearest, LLC · Nearest Classroom</p>
      <h1 style={{ fontSize: 24, margin: "6px 0 2px" }}>{e.kind === "pro" ? "Professional training enrollment" : "Model enrollment"} — signed agreement</h1>
      <p style={{ fontSize: 13, color: "#666", marginTop: 0 }}>Terms version {e.termsVersion}{e.termsVersion !== terms.version ? ` (current version is ${terms.version})` : ""}</p>

      <table style={{ fontSize: 14, borderCollapse: "collapse", margin: "10px 0 16px" }}><tbody>
        {row("Name", [d.first, d.last].filter(Boolean).join(" "))}
        {row("Email", d.email)}
        {row("Account", d.type === "professional" ? "Professional" : d.type === "student" ? `Student${d.verified === "verified" ? " (verified)" : ""}` : "Nearest account (18+)")}
        {row("City / ZIP", [d.city ? `${d.city}, ${d.cityState}` : "", e.zip].filter(Boolean).join(" · "))}
        {e.kind === "pro" && row("Main service", d.category)}
        {row(e.kind === "pro" ? "Wants to learn" : "Styles", listOf(prefs.styles))}
        {e.kind === "pro" ? row("Experience", listOf(prefs.experience)) : row("Hair length", listOf(prefs.length))}
        {row("Usually available", listOf(prefs.days))}
        {row("Will travel", listOf(prefs.travel))}
        {row("T-shirt size", shirtOf(e))}
        {e.kind === "model" && row("Allergies / sensitivities", e.allergies)}
        {row("Status", e.status === "active" ? "Active" : e.status === "pending_guardian" ? "Waiting for parent/guardian" : e.status === "paused" ? "Paused" : "Removed")}
      </tbody></table>

      <h2 style={{ fontSize: 16, margin: "12px 0 6px" }}>Agreed to</h2>
      <ul style={{ fontSize: 14, lineHeight: 1.5, paddingLeft: 18, margin: 0 }}>
        {ACKS.map((a) => <li key={a}>☑ {a}</li>)}
        <li>☑ {MEDIA_TEXT[e.kind as "pro" | "model"]} <i>(separate consent)</i></li>
      </ul>

      <Signature label="Participant" printed={e.printedName} sig={e.signature} at={e.signedAt} ip={e.ip} />
      {(e.guardianSignedAt || e.status === "pending_guardian") && (
        e.guardianSignedAt ? (
          <>
            <Signature label="Parent / legal guardian" printed={e.guardianPrinted} sig={e.guardianSignature} at={e.guardianSignedAt} ip={e.guardianIp} />
            <table style={{ fontSize: 13, borderCollapse: "collapse" }}><tbody>
              {row("Guardian name", e.guardianName)}{row("Relationship", e.guardianRelationship)}{row("Phone", e.guardianPhone)}{row("Email", e.guardianSignerEmail)}
            </tbody></table>
          </>
        ) : <p style={{ fontSize: 14 }}><b>Parent / legal guardian:</b> not signed yet (link sent to {e.guardianEmail ?? "—"} {when(e.guardianSentAt)}).</p>
      )}

      <h2 style={{ fontSize: 16, margin: "22px 0 6px" }}>Terms and Conditions (version {terms.version === e.termsVersion ? e.termsVersion : `${terms.version} — current`})</h2>
      {terms.sections.map((s, i) => (
        <section key={i} style={s.title === RISK_TITLE ? { border: "2px solid #111", borderRadius: 10, padding: "8px 12px", margin: "10px 0" } : { margin: "10px 0" }}>
          <h3 style={{ fontSize: 14, margin: "0 0 4px" }}>{i + 1}. {s.title}</h3>
          {s.body.split(/\n\n+/).map((p, j) => <p key={j} style={{ fontSize: 13, lineHeight: 1.5, margin: "0 0 6px" }}>{p}</p>)}
        </section>
      ))}

      {(e.history ?? []).length > 0 && (
        <>
          <h2 style={{ fontSize: 16, margin: "22px 0 6px" }}>Earlier signed versions</h2>
          {(e.history as { termsVersion?: string; printedName?: string; signedAt?: string; guardianPrinted?: string; guardianSignedAt?: string }[]).map((h, i) => (
            <p key={i} style={{ fontSize: 13, margin: "2px 0" }}>Version {h.termsVersion ?? "—"} · signed by {h.printedName ?? "—"} {when(h.signedAt)}{h.guardianSignedAt ? ` · guardian ${h.guardianPrinted ?? ""} ${when(h.guardianSignedAt)}` : ""}</p>
          ))}
        </>
      )}
      <style>{`@media print { .noprint { display: none } }`}</style>
    </main>
  );
}

function Signature({ label, printed, sig, at, ip }: { label: string; printed: string | null; sig: string | null; at: Date | null; ip: string | null }) {
  return (
    <div style={{ marginTop: 18, borderTop: "1px solid #ddd", paddingTop: 12 }}>
      <p style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".1em", color: "#666", margin: "0 0 6px" }}>{label} signature</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {sig ? <img src={sig} alt={`Signature of ${printed ?? "the signer"}`} style={{ height: 80, border: "1px solid #eee", borderRadius: 6 }} /> : <p>—</p>}
      <p style={{ fontSize: 14, margin: "6px 0 0" }}><b>{printed ?? "—"}</b> · {when(at)}{ip ? ` · IP ${ip}` : ""}</p>
    </div>
  );
}
