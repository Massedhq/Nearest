import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { resendClassroomGuardian } from "@/app/classroom-actions";
import { getViewer } from "@/lib/viewer";
import { isKind, enrollmentFor, getTerms, CONFIRM, EARLY_LINE, NO_GUARANTEE, NO_GUARANTEE_PRO } from "@/lib/classroom";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nearest Classroom", robots: { index: false } };

/** After signing: the owner's confirmation wording, or "waiting for your parent/guardian" for under-18 models. */
export default async function ClassroomDone({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  const viewer = await getViewer();
  if (!viewer?.user) redirect(`/classroom/${kind}`);
  const [e, terms] = await Promise.all([enrollmentFor(viewer.user.id, kind), getTerms()]);
  if (!e || e.status === "removed") redirect(`/classroom/${kind}`);
  const home = kind === "pro" ? "/pro/home#classroom" : "/account#classroom";
  const sent = (await searchParams).sent === "1";
  const pending = e.status === "pending_guardian";

  return (
    <div className="scr">
      <TopBar back={home} />
      <div className="body" style={{ gap: 14 }}>
        {pending ? (
          <>
            <span className="eyebrow">Nearest Classroom · Almost done</span>
            <h1 className="disp h2">Waiting for your parent or guardian</h1>
            <span className="small muted">You signed. Because you&apos;re under 18, we emailed <b>{e.guardianEmail ?? "your parent or guardian"}</b> a link to read the Terms and sign for you. Your enrollment is pending until they do.</span>
            {sent && <div className="card ok small"><span>We sent the link again.</span></div>}
            <form action={resendClassroomGuardian}><button className="btn ghost" style={{ width: "100%" }}>Send the link again</button></form>
          </>
        ) : (
          <>
            <div className="center" style={{ fontSize: 40, color: "#9FD8B8" }} aria-hidden="true">✓</div>
            <h1 className="disp h2 center">{CONFIRM[kind]}</h1>
            <div className="card" style={{ gap: 6 }}>
              <span className="eyebrow">Early access</span>
              <span className="small">{EARLY_LINE[kind]}</span>
            </div>
            {e.status === "paused" && <div className="card warn small"><span>Your enrollment is paused right now. Questions? Email support@usenearest.com.</span></div>}
            {e.termsVersion !== terms.version && <Link className="btn" href={`/classroom/${kind}?resign=1`}>Sign the updated Terms</Link>}
          </>
        )}
        <span className="xs muted center">{kind === "pro" ? NO_GUARANTEE_PRO : NO_GUARANTEE}</span>
        <Link className="btn" href={home}>Go to my dashboard</Link>
        <Link className="link small center" href={`/classroom/agreement/${e.id}`}>View my signed agreement</Link>
      </div>
    </div>
  );
}
