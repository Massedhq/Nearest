import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { TopBar } from "@/components/TopBar";
import { CustomerSignUpForm } from "@/components/CustomerSignUpForm";
import { safePartnerNext } from "@/lib/customers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your account", robots: { index: false, follow: false } };

/**
 * "I'm not a student" (front page, 2026-12-23, owner): the same 18+ account partner pages use (name, date of birth, email
 * code — no school, ID or parent step). After it they land on /calls: Model Calls from public professionals only.
 */
export default async function NotAStudentJoin({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safePartnerNext((await searchParams).next) ?? "/calls";
  const { userId } = await auth();
  if (userId) redirect(next === "/calls" ? "/go" : next);
  return (
    <div className="scr">
      <TopBar title="Create your account" back="/" />
      <div className="body">
        <h1 className="disp h2">Create your account</h1>
        <p className="small muted p">Book Model Calls and help a professional grow. You must be 18 or older.</p>
        <div className="lightbox"><CustomerSignUpForm next={next} partnerName="Model Calls" /></div>
        <p className="small muted" style={{ textAlign: "center", margin: 0 }}>Are you a student? <Link className="link" href="/sign-up">Sign up as a student</Link> for student prices.</p>
      </div>
    </div>
  );
}
