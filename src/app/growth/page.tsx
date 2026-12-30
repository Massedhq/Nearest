import Image from "next/image";
import Link from "next/link";
import { getViewer } from "@/lib/viewer";
import { ensureGrowth, getRules, capacityFor, partnerForUser } from "@/lib/growth/core";
import { applyContext } from "@/lib/growth/attribution";
import { usd } from "@/lib/growth/rules";

export const dynamic = "force-dynamic";

/** usenearest.com/growth — private welcome page. Never linked from the site menu, footer or sitemap. */
export default async function GrowthWelcome() {
  await ensureGrowth();
  const [viewer, rules, tx, ctx] = await Promise.all([getViewer(), getRules(), capacityFor("TX"), applyContext()]);
  const mine = viewer?.user ? await partnerForUser(viewer.user.id) : null;
  const invited = Boolean(ctx.invite || ctx.by);
  const [l1] = rules.rates;
  return (
    <div className="scr ws gp">
      <div className="top"><Image src="/brand/nearest-wordmark-dark.png" alt="Nearest" width={110} height={62} style={{ height: 34, width: "auto" }} /><span className="sp" style={{ flex: 1 }} />{invited && <span className="tag">Private invitation</span>}</div>
      <div className="body" style={{ gap: 16 }}>
        <span className="eyebrow">Nearest Founding Growth Partners · Texas 100</span>
        <h1 className="disp h1" style={{ margin: 0 }}>Help build Nearest. Earn from every booking you bring.</h1>
        <p className="muted p">Introduce beauty, grooming and wellness professionals and customers to Nearest. You earn a commission each time they complete a paid booking — for {rules.months} months per person.</p>
        {ctx.by && <div className="card small"><span><b>{ctx.by.displayName}</b> invited you to apply.</span></div>}
        <div className="card pearl" style={{ gap: 6 }}>
          <b>How you earn</b>
          <span className="small">{usd(l1)} when a professional you brought completes a paid booking</span>
          <span className="small">{usd(l1)} when a customer you brought completes a paid booking</span>
          <span className="small">Brought both? You earn both — {usd(l1 * 2)} on that booking.</span>
        </div>
        <div className="card" style={{ gap: 6 }}>
          <b className="small">Free to join. No quota. No following needed.</b>
          <span className="xs muted">18 or older and based in Texas. {tx.left > 0 ? `${tx.left} of ${tx.capacity} founding spots left.` : "Every founding spot is taken — you can still join the waitlist."}</span>
          <span className="xs muted">Grow to Growth Ambassador ({usd(rules.rates[1])} per side) and Executive Growth Partner ({usd(rules.rates[2])} per side) with steady results.</span>
        </div>
        <div className="card" style={{ gap: 4 }}>
          <b className="small">Three steps</b>
          <span className="xs muted">1. Create your partner account · 2. Sign your agreements · 3. Get your links and QR codes</span>
        </div>
        {mine ? (
          <Link className="btn" href="/growth/dashboard">Open my dashboard</Link>
        ) : invited && rules.enrollmentOpen ? (
          <Link className="btn" href="/growth/register">Create Partner Account</Link>
        ) : (
          <div className="card warn small"><span>{ctx.expired ? "This invitation has expired or was already used. Ask the person who invited you for a new link." : !rules.enrollmentOpen ? "Enrollment is closed right now." : "Growth Partners join by invitation. Open the invitation link you were sent to create your account."}</span></div>
        )}
        {!mine && <Link className="btn ghost" href="/growth/login">Partner Login</Link>}
        <p className="xs muted" style={{ textAlign: "center" }}>Commissions come only from genuine completed bookings. Nearest never promises income.</p>
      </div>
    </div>
  );
}
