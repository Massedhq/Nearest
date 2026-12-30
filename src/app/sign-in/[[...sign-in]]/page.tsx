import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import Image from "next/image";
import { NearestSignIn } from "@/components/NearestSignIn";
import { TopBar } from "@/components/TopBar";

export const metadata = { title: "Sign in" };

/** Only the sales-rep, Lead Contributor and partner booking pages may send someone back after sign-in; everyone else goes to /go as before. */
function repNext(raw: string | undefined) {
  // Partner pages too: someone booking a partner signs in and goes straight back to that booking (2026-11-09).
  if (raw && /^\/link\/[a-z0-9-]{2,40}(\/[A-Za-z0-9/?&=%,._-]*)?$/.test(raw)) return raw;
  if (raw && /^\/book\/class\/[0-9a-f-]{36}$/.test(raw)) return raw; // Model Call Class share link (/mc/<id>)
  if (raw && /^\/bookings\/[0-9a-f-]{36}(\/finish)?$/.test(raw)) return raw; // "View appointment" / "Finish now" email links (2026-12-13)
  if (raw === "/calls") return raw; // non-students' Model Calls (2026-12-23)
  if (raw && /^\/classroom\/(pro|model|agreement\/[0-9a-f-]{36})$/.test(raw)) return raw; // Nearest Classroom (2026-12-28)
  if (raw && /^\/(class|model-call)\/[a-z0-9-]{1,60}(\/hold)?$/.test(raw)) return raw; // free classes: back to hold their seat (2026-12-25)
  if (raw && /^\/growth\/(dashboard|register)$/.test(raw)) return raw; // Growth Partners portal (2026-12-30)
  if (raw && /^\/book\/custom\/[0-9a-f]{32}$/.test(raw)) return raw; // a professional's custom booking link (/o/<token>, 2026-12-12)
  return raw && /^\/(cards$|rep(\/|$|\?)|api\/rep\/accept\?token=[0-9a-f]{48}$|leads$|api\/leads\/accept\?token=[0-9a-f]{48}$|pro\/assistant$|api\/assistant\/accept\?token=[0-9a-f]{48}$|outreach$|api\/team\/accept\?token=[0-9a-f]{48}$)/.test(raw) ? raw : "/go";
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string }> }) {
  const next = repNext((await searchParams).redirect_url);
  const { userId } = await auth();
  if (userId) redirect(next); // already signed in → straight to their account
  return (
    <div className="scr">
      <TopBar back="/" />
      <div className="body">
        <Image src="/brand/nearest-monogram.png" alt="" width={84} height={84} />
        <h1 className="disp h1">Welcome back</h1>
        <div className="lightbox"><NearestSignIn signUpHref="/sign-up" afterSignIn={next} /></div>
      </div>
    </div>
  );
}
