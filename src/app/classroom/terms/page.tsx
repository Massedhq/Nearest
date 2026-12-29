import { getTerms, RISK_TITLE } from "@/lib/classroom";
import { PrintButton } from "@/components/classroom/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nearest Classroom Terms and Conditions", robots: { index: false } };

/** The current Nearest Classroom Terms, printable (Print / Download PDF from the enrollment Terms window). */
export default async function ClassroomTerms() {
  const t = await getTerms();
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "32px 22px", background: "#fff", color: "#1b1a18", minHeight: "100svh", fontFamily: "inherit" }}>
      <div className="noprint" style={{ textAlign: "right", marginBottom: 12 }}><PrintButton /></div>
      <p style={{ fontSize: 12, letterSpacing: ".12em", textTransform: "uppercase", color: "#666", margin: 0 }}>Nearest, LLC · Nearest Classroom</p>
      <h1 style={{ fontSize: 26, margin: "6px 0 4px" }}>Terms and Conditions</h1>
      <p style={{ fontSize: 13, color: "#666", marginTop: 0 }}>Version {t.version}</p>
      {t.sections.map((s, i) => (
        <section key={i} style={s.title === RISK_TITLE ? { border: "2px solid #111", borderRadius: 10, padding: "10px 14px", margin: "14px 0" } : { margin: "14px 0" }}>
          <h2 style={{ fontSize: 16, margin: "0 0 6px" }}>{i + 1}. {s.title}</h2>
          {s.body.split(/\n\n+/).map((p, j) => <p key={j} style={{ fontSize: 14, lineHeight: 1.55, margin: "0 0 8px" }}>{p}</p>)}
        </section>
      ))}
      <style>{`@media print { .noprint { display: none } }`}</style>
    </main>
  );
}
