import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ModelCallGallery } from "@/components/ModelCallGallery";
import type { LiveClass } from "@/lib/live-classes";
import { fmtDate, fmtTime, money } from "@/lib/time";

/** A Model Call Class as models see it — looks like any Model Call, no class wording (2026-11-28). */
export function ClassCallCard({ c, city, left, href }: { c: LiveClass; city: string | null; left: number; href: string }) {
  return (
    <div className="card" style={{ padding: 0, gap: 0, overflow: "hidden" }}>
      <ModelCallGallery photos={c.photos} video={null} alt={c.modelTitle} radius={0} ratio="5 / 4" />
      <div className="col" style={{ gap: 10, padding: 14 }}>
        <div className="row between" style={{ alignItems: "flex-start" }}>
          <span className="col" style={{ gap: 2 }}>
            <span className="disp" style={{ fontSize: 22, lineHeight: 1.05 }}>{c.modelTitle}</span>
            <span className="small">Nearest{city ? <span className="muted"> • {city}</span> : null}</span>
          </span>
          <span className="col" style={{ alignItems: "flex-end", gap: 2 }}>
            <span className="xs muted">From</span>
            <span className="b" style={{ fontSize: 18 }}>{money(Math.min(c.priceOwnCents, c.priceHairCents))}</span>
          </span>
        </div>
        <div className="row small"><Icon name="cal" size="s" /> {fmtDate(c.startsAt)} • from {fmtTime(c.startsAt)} • {c.serviceMinutes} min</div>
        <div className="chips"><span className="tag warn">{left} spot{left === 1 ? "" : "s"} left</span><span className="tag">18+</span></div>
        {c.modelAbout && <p className="small muted p" style={{ margin: 0 }}>{c.modelAbout}</p>}
        <Link className="btn sm" href={href} style={{ width: "100%" }}>Book a spot</Link>
      </div>
    </div>
  );
}
