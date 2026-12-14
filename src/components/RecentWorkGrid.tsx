import { RecentBookingsAlbum, type AlbumItem } from "./RecentBookingsAlbum";

/**
 * Recent bookings (2026-12-14, owner): no longer a full-page grid. Photos/videos from real appointments collapse into ONE
 * labeled album card (cover + count); Open album shows them grouped by service and date, filterable, with one Book
 * button per group and a full-size swipe viewer. Captions: service + date, never the client.
 * Server wrapper: book links are worked out here, so the client album gets plain data only.
 */
export function RecentWorkGrid({ items, bookHref, accent = "#E8C4C0", title = "Recent bookings album" }: {
  items: { id: string; kind: "image" | "video"; url: string; serviceName: string; at: Date; serviceId: string | null; bookingId?: string }[];
  bookHref?: (serviceId: string) => string | null;
  accent?: string;
  title?: string;
}) {
  const plain: AlbumItem[] = items.map((m) => ({
    id: m.id, kind: m.kind, url: m.url,
    service: m.serviceName.split(" + ")[0].trim(),
    at: m.at.toISOString(),
    group: m.bookingId ?? `${m.serviceName}|${m.at.toISOString()}`,
    bookHref: m.serviceId && bookHref ? bookHref(m.serviceId) : null,
  }));
  return <RecentBookingsAlbum items={plain} accent={accent} title={title} />;
}
