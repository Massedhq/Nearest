import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { NearestSignIn } from "@/components/NearestSignIn";

export const dynamic = "force-dynamic";

/** Partner Login — partners sign in on their own, with their email and password (or email code). */
export default async function GrowthLogin({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next === "register" ? "/growth/register" : "/growth/dashboard";
  const { userId } = await auth();
  if (userId) redirect(next);
  return (
    <div className="scr ws gp">
      <div className="top"><Link href="/growth" aria-label="Back"><Image src="/brand/nearest-wordmark-dark.png" alt="Nearest" width={110} height={62} style={{ height: 34, width: "auto" }} /></Link></div>
      <div className="body" style={{ gap: 14 }}>
        <span className="eyebrow">Nearest Growth Partners</span>
        <h1 className="disp h1" style={{ margin: 0 }}>Partner Login</h1>
        <div className="lightbox"><NearestSignIn signUpHref="/growth/register" afterSignIn={next} /></div>
      </div>
    </div>
  );
}
