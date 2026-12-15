import { RecentBookingsAlbum, type AlbumItem } from "./RecentBookingsAlbum";

/**
 * Recent bookings (2026-12-14, owner): no longer a full-page grid. Photos/videos from real appointments collapse into ONE
 * labeled album card (cover + count); Open album shows them grouped by service and date, filterable, with one Book
 * button per group and a full-size swipe viewer. Captions: service + date, never the client.
 * Server wrapper: book links are worked out here, so the client album gets plain data only.
 */
export function RecentWorkGrid({ items, bookHref, fallbackHref = null, accent = "#E8C4C0", title = "Recent bookings album" }: {
  items: { id: string; kind: "image" | "video"; url: string; serviceName: string; at: Date; serviceId: string | null; bookingId?: string }[];
  bookHref?: (serviceId: string | null, serviceName: string) => string | null;
  /** When a booking's service can't be booked by name/id any more (removed, renamed, or a custom link), send people
   *  to the full service list instead of showing no button (2026-12-15, owner). */
  fallbackHref?: string | null;
  accent?: string;
  title?: string;
}) {
  const plain: AlbumItem[] = items.map((m) => ({
    id: m.id, kind: m.kind, url: m.url,
    service: m.serviceName.split(" + ")[0].trim(),
    at: m.at.toISOString(),
    group: m.bookingId ?? `${m.serviceName}|${m.at.toISOString()}`,
    ...(() => {
      const direct = bookHref ? bookHref(m.serviceId, m.serviceName.split(" + ")[0].trim()) : null;
      if (direct) return { bookHref: direct, bookLabel: null };
      return fallbackHref ? { bookHref: fallbackHref, bookLabel: "See services to book" } : { bookHref: null, bookLabel: null };
    })(),
  }));
  return <RecentBookingsAlbum items={plain} accent={accent} title={title} />;
}
