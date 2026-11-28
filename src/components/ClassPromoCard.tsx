import Link from "next/link";
import { ClassSeatsBar } from "@/components/ClassSeatsBar";
import { classCounts, seatsLeft, type LiveClass } from "@/lib/live-classes";
import { fmtDate, fmtTime, money } from "@/lib/time";

/** "New hands-on class" card for a hairdresser (pro Home + Learn at Nearest). */
export async function ClassPromoCard({ c, mine, label = "New hands-on class" }: { c: LiveClass; mine?: boolean; label?: string }) {
  const k = await classCounts(c.id);
  const left = seatsLeft(c, k);
  return (
    <Link href={`/pro/learn/class/${c.id}`} className="card" style={{ textDecoration: "none", color: "inherit", gap: 10 }}>
      <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
        {c.photos[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.photos[0]} alt="" style={{ width: 72, aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12, flex: "none" }} />
        )}
        <div className="col g4 grow" style={{ minWidth: 0 }}>
          <span className="eyebrow">{mine ? "Your seat is reserved" : label}</span>
          <span className="b">{c.title}</span>
          <span className="small muted">with {c.educatorName} · {fmtDate(c.startsAt)} · {fmtTime(c.startsAt)}</span>
          {!mine && <span className="small b" style={{ color: "#E3C58A" }}>{money(c.seatPriceCents)} · work on a real model</span>}
        </div>
      </div>
      {!mine && <ClassSeatsBar left={left} total={c.seats} />}
    </Link>
  );
}
