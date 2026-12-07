/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

/** Grid of photos/videos from real appointments (partner + student pages). Captions: service + date, never the client. */
export function RecentWorkGrid({ items, bookHref, accent = "#E8C4C0" }: {
  items: { id: string; kind: "image" | "video"; url: string; serviceName: string; at: Date; serviceId: string | null }[];
  bookHref?: (serviceId: string) => string | null;
  accent?: string;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 8 }}>
      {items.map((m) => {
        const href = m.serviceId && bookHref ? bookHref(m.serviceId) : null;
        return (
          <figure key={m.id} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 4 }}>
            {m.kind === "video"
              ? <video src={m.url} controls playsInline preload="metadata" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 12, background: "#111" }} />
              : <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={`${m.serviceName} from a recent booking`} loading="lazy" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 12, display: "block" }} /></a>}
            <figcaption style={{ fontSize: 12, lineHeight: 1.35 }}>
              <span style={{ fontWeight: 700 }}>{m.serviceName}</span>
              <span style={{ opacity: 0.7 }}> · {m.at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}</span>
              {href && <> · <Link href={href} style={{ color: accent, fontWeight: 700 }}>Book this</Link></>}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
