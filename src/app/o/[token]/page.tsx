import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { offerByToken, offerPro, offerProblem } from "@/lib/custom-offers";
import { money } from "@/lib/time";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your booking link", robots: { index: false, follow: false } };

/**
 * A professional's custom booking link (usenearest.com/o/<token>, 2026-12-12). Partner-side links go straight to the
 * partner page's booking pages. Student-side links show the service here; booking happens in the student app.
 */
export default async function CustomOfferLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = await offerByToken(token);
  if (!o) notFound();
  const pro = await offerPro(o);
  if (!pro) notFound();
  if (o.side === "partner" && pro.p.slug) redirect(`/link/${pro.p.slug}/custom/${o.token}`);
  const { userId } = await auth();
  const problem = await offerProblem(o, null);
  const book = `/book/custom/${o.token}`;
  const name = pro.p.displayName || [pro.first, pro.last].filter(Boolean).join(" ") || "Your professional";
  return (
    <div className="scr">
      <div className="top" style={{ justifyContent: "center" }}><Image src="/brand/nearest-wordmark.png" alt="Nearest" width={140} height={36} /></div>
      <div className="body">
        <div className="row" style={{ gap: 12 }}>
          {pro.p.photoUrl ? <Image src={pro.p.photoUrl} alt="" width={56} height={56} style={{ borderRadius: 28, objectFit: "cover" }} /> : null}
          <div className="col" style={{ gap: 2 }}><span className="b">{name}</span>{pro.p.businessName && <span className="small muted">{pro.p.businessName}</span>}</div>
        </div>
        <div className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Made just for you</span>
          <span className="disp h2">{o.name}{o.adultsOnly ? " (18+)" : ""}</span>
          <div className="row small"><Icon name="clock" size="s" /> {o.durationMin} minutes</div>
          <div className="row between"><span className="small">Price</span><span className="b">{money(o.priceCents)}</span></div>
          {o.about && <p className="small p" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{o.about}</p>}
        </div>
        {problem ? (
          <div className="card small">{problem}</div>
        ) : userId ? (
          <Link className="btn" href={book}>Pick a time</Link>
        ) : (
          <>
            <Link className="btn" href={`/sign-in?redirect_url=${encodeURIComponent(book)}`}>Sign in to book</Link>
            <Link className="btn ghost" href="/sign-up">Create my student account</Link>
            <span className="xs muted" style={{ textAlign: "center" }}>Booked in the Nearest student app. New here? Create your account and finish verifying, then open this link again.</span>
          </>
        )}
      </div>
    </div>
  );
}
