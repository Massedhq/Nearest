import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer, clerkContact } from "@/lib/viewer";
import { ensureGrowth, getRules, partnerForUser, capacityFor } from "@/lib/growth/core";
import { applyContext } from "@/lib/growth/attribution";
import { GrowthSignUpForm } from "@/components/GrowthSignUpForm";
import { GrowthDetailsForm } from "@/components/growth/GrowthDetailsForm";

export const dynamic = "force-dynamic";

/** Create Partner Account: step 1 = sign-in (email code + password, or an existing Nearest login), step 2 = partner details. */
export default async function GrowthRegister() {
  await ensureGrowth();
  const viewer = await getViewer();
  if (viewer?.user && (await partnerForUser(viewer.user.id))) redirect("/growth/dashboard");
  const [rules, ctx, tx] = await Promise.all([getRules(), applyContext(), capacityFor("TX")]);
  const allowed = rules.enrollmentOpen && Boolean(ctx.invite || ctx.by);
  const c = viewer ? await clerkContact() : null;
  const u = viewer?.user;
  return (
    <div className="scr ws gp">
      <div className="top"><Link href="/growth" aria-label="Back"><Image src="/brand/nearest-wordmark-dark.png" alt="Nearest" width={110} height={62} style={{ height: 34, width: "auto" }} /></Link><span className="sp" style={{ flex: 1 }} /><span className="xs muted">Step 1 of 3</span></div>
      <div className="body" style={{ gap: 14 }}>
        {!allowed ? (
          <div className="card warn" style={{ gap: 10 }}>
            <b>{!rules.enrollmentOpen ? "Enrollment is closed right now." : ctx.expired ? "This invitation has expired or was already used." : "Growth Partners join by invitation."}</b>
            <span className="small">Open the invitation link you were sent, or ask the person who invited you for a new one.</span>
            <Link className="btn ghost" href="/growth/login">Partner Login</Link>
          </div>
        ) : !viewer ? (
          <div className="lightbox"><GrowthSignUpForm /></div>
        ) : (
          <>
            {tx.left <= 0 && <div className="card warn small"><span>Every Texas founding spot is taken right now. Finish your account and you&apos;ll be on the waitlist — Nearest contacts you if a spot opens.</span></div>}
            <GrowthDetailsForm initial={{
              first: u?.firstName ?? c?.clerkUser.firstName ?? "", last: u?.lastName ?? c?.clerkUser.lastName ?? "",
              email: c?.email ?? u?.email ?? "", phone: u?.phone ?? c?.typedPhone ?? "", dob: u?.dateOfBirth ?? c?.dob ?? "",
              display: c?.clerkUser.firstName ?? u?.firstName ?? "",
            }} invitedBy={ctx.by?.displayName ?? null} />
          </>
        )}
      </div>
    </div>
  );
}
