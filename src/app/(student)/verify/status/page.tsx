import Link from "next/link";
import { VerifyExits } from "@/components/VerifyExits";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/student";
import { restartVerification } from "@/app/verify-actions";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Verification" };

const rejected0 = (s: string) => s === "rejected";

export default async function VerifyStatus() {
  const { profile, user } = await requireStudent();
  const minor = (await import("@/lib/guardian")).needsGuardian(user);
  if (profile.verificationStatus === "verified") redirect("/home");
  if (profile.verificationStatus === "unverified") redirect("/verify");
  // Came from a GRANTED Gold Card: what they sent already counts for the card — back to it.
  if (!rejected0(profile.verificationStatus)) { const to = await (await import("@/lib/relay")).relayNext(user.id); if (to) redirect(to); }
  const rejected = profile.verificationStatus === "rejected";
  return (
    <div className="scr">
      <div className="top"><span className="sp" /><div className="t">Verification</div><span className="sp" /></div>
      <div className="body" style={{ alignItems: "center", textAlign: "center" }}>
        {minor && profile.guardianStatus !== "approved" && (
          <Link className="card warn small" href="/verify/parent" style={{ textDecoration: "none", color: "inherit", width: "100%" }}>
            <span className="b">{profile.guardianStatus === "declined" ? "Your parent declined" : "Waiting for your parent to approve"}</span>
            <span className="muted">Because you&apos;re under 18, your parent or guardian also has to approve by email. Tap to resend or change their email.</span>
          </Link>
        )}
        <div style={{ width: 104, height: 104, borderRadius: 52, border: "2px solid #ECE8E1", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 40 }}>
          <Icon name={rejected ? "alert" : "clock"} size="xl" />
        </div>
        <h1 className="disp h1">{rejected ? "We couldn't verify you yet" : "Verification in review"}</h1>
        {rejected ? (
          <>
            <p className="muted p">{profile.reviewNote ?? "Your photos didn't show enough to confirm your school."}{profile.proofType === "enrollment" ? " You can try again with a school ID or another proof-of-enrollment document." : ""}</p>
            <form action={restartVerification} style={{ width: "100%" }}><button className="btn" type="submit">Try again</button></form>
          </>
        ) : (
          <>
            <p className="muted p">A Nearest team member is checking your {profile.proofType === "enrollment" ? "proof of enrollment" : "school ID"}. This usually takes less than a day. Check back here anytime.</p>
            <div className="card small" style={{ textAlign: "left", width: "100%" }}>
              <div className="row"><Icon name="check" size="s" /> School selected</div>
              <div className="row"><Icon name="check" size="s" /> {profile.proofType === "enrollment" ? "Proof of enrollment and selfie submitted" : "School ID and selfie submitted"}</div>
              <div className="row"><Icon name="clock" size="s" /> Review</div>
            </div>
          </>
        )}
        <div style={{ flex: 1 }} />
        <div style={{ width: "100%", textAlign: "left" }}><VerifyExits /></div>
      </div>
    </div>
  );
}
