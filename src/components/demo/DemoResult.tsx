import Image from "next/image";
import Link from "next/link";
import { Icon } from "../Icon";
import { money } from "@/lib/time";
import type { DemoCard } from "@/lib/demo";

/**
 * A Marketplace Demo Profile in a results list (2026-12-29). Same card as a real professional, but: a "Sample
 * profile" tag instead of the Approved badge, no rating, no favorites, no openings, and it opens /demo/<id>.
 * Prices only where the page already shows prices (signed-in Explore), never on browse.
 */
export function DemoResult({ d, showPrice = true }: { d: DemoCard; showPrice?: boolean }) {
  const initials = d.displayName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="card">
      <div className="row top-a">
        {d.photoUrl ? <Image src={d.photoUrl} alt="" width={52} height={52} style={{ borderRadius: 26, objectFit: "cover" }} /> : <div className="avatar">{initials}</div>}
        <div className="col g4 grow">
          <div className="row between" style={{ gap: 8 }}><span className="h3">{d.displayName}</span><span className="tag" title="Sample profile — not bookable yet">Sample profile</span></div>
          {d.category && <span className="small" style={{ color: "#D8D2C6" }}>{d.category}</span>}
          {d.businessName && d.businessName !== d.displayName && <span className="small muted">{d.businessName}</span>}
          {d.city && <span className="muted small row" style={{ gap: 4 }}><Icon name="pin" size="s" /> {d.city}</span>}
        </div>
      </div>
      {d.photos.length > 0 && (
        <div className="grid3">
          {d.photos.map((u) => <div key={u} className="ph" style={{ height: 88, padding: 0 }}><Image src={u} alt="" fill sizes="120px" style={{ objectFit: "cover" }} /></div>)}
        </div>
      )}
      {showPrice
        ? d.firstService && <div className="row between"><span className="small">{d.firstService}</span><span className="b">from {money(d.minPrice ?? 0)}</span></div>
        : d.services.length > 0 && <div className="chips">{d.services.map((s) => <span key={s} className="tag">{s}</span>)}</div>}
      <Link className="btn ghost sm" href={`/demo/${d.id}`} style={{ width: "100%" }}>View sample profile</Link>
    </div>
  );
}
