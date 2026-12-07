/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { db, partnerPages } from "@/db";
import { eq } from "drizzle-orm";
import { requirePro } from "@/lib/pro";
import { recentWork } from "@/lib/recent-work";
import { fmtDate } from "@/lib/time";
import { TopBar } from "@/components/TopBar";
import { Tabs } from "@/components/Tabs";
import { SideSwitch } from "@/components/SideSwitch";

export const metadata = { title: "Recent bookings gallery" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  approved: ["ok", "Client approved — showing on your page"],
  asked: ["warn", "Waiting for the client to approve"],
  declined: ["", "Client said no — private, only you see it"],
};

/**
 * The professional's own gallery of the photos and videos they took at appointments (added on each appointment after
 * Finish). Side-aware: partner-page bookings on the Partner side, student bookings on the Student side. Approved ones
 * also show on the matching public page — partner page bookings on the partner booking profile and under that service.
 */
export default async function RecentWork() {
  const { user } = await requirePro({ assistant: true });
  const { currentSide } = await import("@/lib/pro-side");
  const view = await currentSide(user.id);
  const items = await recentWork(user.id, { channel: view.side, approvedOnly: false, limit: 60 });
  const partner = await db.query.partnerPages.findFirst({ where: eq(partnerPages.userId, user.id) });
  const onPartner = view.side === "partner";
  return (
    <div className="scr">
      <TopBar title="Recent bookings gallery" back="/pro/business" />
      <div className="body">
        <SideSwitch side={view.side} canSwitch={view.canSwitch} back="/pro/recent-work" />
        <p className="small muted p">
          The photos and videos you took at your appointments, newest first. Add them on the appointment after you tap Finish.
          Once the client approves, they show on {onPartner ? "your partner booking profile (Recent bookings) and under that service when someone books it" : "your profile under the client's review"} — never with the client&apos;s name.
        </p>
        {onPartner && partner && <Link className="link small" href={`/pro/partner-preview`}>See my partner page</Link>}
        {items.length === 0 && <div className="card small muted">No appointment photos yet{view.side ? ` on the ${view.side === "partner" ? "Partner" : "Student"} side` : ""}. After you finish an appointment, open it and add your photos under &quot;Photos from your appointment.&quot;</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
          {items.map((m) => {
            const [tag, text] = STATUS[m.consent ?? "asked"] ?? STATUS.asked;
            return (
              <div key={m.id} className="card" style={{ padding: 8, gap: 6 }}>
                {m.kind === "video"
                  ? <video src={m.url} controls playsInline preload="metadata" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 10, background: "#111" }} />
                  : <img src={m.url} alt={`${m.serviceName} for ${m.clientFirst ?? "a client"}`} loading="lazy" style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 10 }} />}
                <span className="small b">{m.serviceName}</span>
                <span className="xs muted">{m.clientFirst ?? "Client"} · {fmtDate(m.at)}</span>
                <span className={`tag ${tag}`} style={{ alignSelf: "flex-start", whiteSpace: "normal" }}>{text}</span>
                <Link className="link xs" href={`/pro/appointments/${m.bookingId}`}>Open the appointment</Link>
              </div>
            );
          })}
        </div>
      </div>
      <Tabs kind="pro" active="Menu" />
    </div>
  );
}
