import { notFound } from "next/navigation";
import { enrollmentByGuardianToken, getTerms, ACKS, MEDIA_TEXT, MEDIA_NOTE, RISK_TITLE } from "@/lib/classroom";
import { GuardianClassroomForm } from "@/components/classroom/GuardianClassroomForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Parent or guardian signature — Nearest Classroom", robots: { index: false } };

/** Public link emailed to a minor's parent/guardian: read the Classroom Terms and sign for them. */
export default async function GuardianClassroomPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await enrollmentByGuardianToken(token);
  if (!found) notFound();
  const terms = await getTerms();
  const first = found.first ?? "your student";
  return (
    <div className="scr">
      <div className="body" style={{ gap: 14, paddingTop: 24 }}>
        <div className="col g4">
          <span className="eyebrow">Nearest Classroom · Parent or legal guardian</span>
          <h1 className="disp h2">Sign for {first}</h1>
          <span className="small muted">{first} enrolled to become a Nearest Model — complimentary hairstyles through our hands-on training workshops and model calls. It&apos;s free, with no fees. Because {first} is under 18, please read the Terms and sign below.</span>
        </div>
        {found.e.status !== "pending_guardian" ? (
          <div className="card ok"><span>This enrollment is already signed. Thank you!</span></div>
        ) : (
          <GuardianClassroomForm token={token} first={first} terms={terms} riskTitle={RISK_TITLE} acks={ACKS} mediaText={MEDIA_TEXT.model} mediaNote={MEDIA_NOTE.model} email={found.e.guardianEmail ?? ""} />
        )}
      </div>
    </div>
  );
}
