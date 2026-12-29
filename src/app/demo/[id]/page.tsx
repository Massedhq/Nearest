import Image from "next/image";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { DemoRequest } from "@/components/demo/DemoRequest";
import { Icon } from "@/components/Icon";
import { demoById, SAMPLE_NOTE } from "@/lib/demo";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sample profile — Nearest", robots: { index: false, follow: false } };

/**
 * A Marketplace Demo Profile (2026-12-29). Looks like a professional's profile, clearly labeled "Sample profile";
 * services have "Request This Service" instead of Book. Inactive profiles 404 for everyone except admins (preview).
 * Prices show to signed-in visitors only — signed-out browse pages never show prices.
 */
export default async function DemoProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, viewer] = await Promise.all([demoById(id), getViewer()]);
  const admin = Boolean(viewer?.admin);
  if (!r || (!r.d.active && !admin)) notFound();
  const d = r.d;
  const signedIn = Boolean(viewer?.user);
  const initials = d.displayName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const back = !signedIn ? "/browse?who=student" : viewer?.user?.accountType === "customer" ? "/browse?who=public" : "/home";
  return (
    <div className="scr">
      <TopBar back={back} />
      <div className="body" style={{ gap: 14 }}>
        {admin && !d.active && <div className="card warn small"><span><b>Preview — this profile is inactive.</b> Visitors can&apos;t see it until it&apos;s activated.</span></div>}
        <div className="row" style={{ gap: 14, alignItems: "center" }}>
          {d.photoUrl
            ? <Image src={d.photoUrl} alt={`${d.displayName}`} width={84} height={84} style={{ borderRadius: 42, objectFit: "cover", flex: "none" }} />
            : <div className="avatar" style={{ width: 84, height: 84, fontSize: 26, flex: "none" }}>{initials}</div>}
          <div className="col g4" style={{ minWidth: 0 }}>
            <span className="tag" style={{ alignSelf: "flex-start" }}>Sample profile</span>
            <h1 className="disp h2" style={{ margin: 0 }}>{d.displayName}</h1>
            {d.businessName && <span className="small muted">{d.businessName}</span>}
            <span className="small row" style={{ gap: 6, flexWrap: "wrap" }}>{r.category && <span>{r.category}</span>}{r.city && <span className="muted row" style={{ gap: 4 }}><Icon name="pin" size="s" />{r.city}</span>}</span>
          </div>
        </div>
        <div className="card pearl small"><span>{SAMPLE_NOTE}</span></div>
        {d.bio && <p className="p" style={{ margin: 0 }}>{d.bio}</p>}
        {(d.specialties ?? []).length > 0 && (
          <div className="col" style={{ gap: 6 }}><span className="eyebrow">Specialties</span><div className="chips">{d.specialties.map((x) => <span key={x} className="tag">{x}</span>)}</div></div>
        )}
        {(d.portfolio ?? []).length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">Portfolio</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
              {d.portfolio.map((u, i) => <Image key={u} src={u} alt={`${r.category ?? "Beauty"} work, sample ${i + 1}`} width={240} height={240} style={{ width: "100%", height: "auto", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />)}
            </div>
          </div>
        )}
        <DemoRequest demoId={d.id} signedIn={signedIn} prices={signedIn}
          services={(d.services ?? []).map((s) => ({ name: s.name, minutes: s.minutes, price: money(s.priceCents) }))} />
        <span className="xs muted center">Sample profiles can&apos;t be booked or paid for. Requests only tell us what to bring to Nearest next.</span>
      </div>
    </div>
  );
}
