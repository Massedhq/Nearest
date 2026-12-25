import Image from "next/image";
import { guardianWaiverByToken, scheduleLines, longDay } from "@/lib/class-series";
import { GuardianWaiverForm } from "@/components/class-series/GuardianWaiverForm";
import { WaiverFields } from "@/components/class-series/WaiverFields";

export const dynamic = "force-dynamic";
export const metadata = { title: "Class waiver", robots: { index: false } };

/** Public: the parent / legal guardian of a model under 18 signs the class waiver from the emailed link (no account). */
export default async function GuardianWaiverPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await guardianWaiverByToken(token);
  return (
    <div className="scr">
      <div className="body" style={{ gap: 14 }}>
        <Image src="/brand/nearest-monogram.png" alt="Nearest" width={64} height={64} />
        {!found ? (
          <div className="card warn"><span className="b">This waiver link isn&apos;t valid.</span><span className="small muted">Ask your student to send it again from the class page.</span></div>
        ) : found.w.signedAt ? (
          <div className="card ok" style={{ gap: 6 }}><span className="b">The waiver is signed.</span><span className="small muted">Signed by {found.w.signerName} on {found.w.signedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" })}. {found.first} is officially signed up for {found.s.studentTitle?.trim() || found.s.title}.</span></div>
        ) : (
          <>
            <span className="eyebrow">Nearest · Class waiver</span>
            <h1 className="disp h1" style={{ margin: 0 }}>{found.first}&apos;s waiver for {found.s.studentTitle?.trim() || found.s.title}</h1>
            <div className="card" style={{ gap: 4 }}>
              <span className="b">{longDay(found.d.startsAt)}</span>
              {scheduleLines(found.d).map((l) => <span key={l} className="small">{l}</span>)}
              <span className="xs muted">A free hands-on class from Nearest. {found.first} is a model: a professional who is learning the look styles their hair. Hair, products and tools are provided.</span>
            </div>
            <GuardianWaiverForm token={token}><WaiverFields signer="guardian" first={found.first} /></GuardianWaiverForm>
          </>
        )}
      </div>
    </div>
  );
}
