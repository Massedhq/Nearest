import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, classDates } from "@/db";
import { getSeries, myHold, readClassCookie, dayLabel, SERIES_SLUG } from "@/lib/class-series";

/**
 * Small "Signing up for: The Fluffy Ponytail · Sun, Jan 11" note — on the sign-up pages (from the class cookie) and,
 * while a seat is held or waiting to be signed up, at the top of the student / pro pages.
 */
export async function ClassNote({ userId, pad }: { userId?: string | null; pad?: boolean }) {
  try {
    const s = await getSeries(SERIES_SLUG);
    if (!s) return null;
    let day: string | null = null;
    let ready = false;
    if (userId) {
      const h = await myHold(userId, s.id);
      if (!h || !["held", "ready"].includes(h.h.status) || h.d.status !== "open") return null;
      day = dayLabel(h.d.startsAt);
      ready = h.h.status === "ready";
    } else {
      const c = await readClassCookie();
      if (!c || c.w || !c.d) return null;
      const d = await db.query.classDates.findFirst({ where: eq(classDates.id, c.d) });
      if (!d) return null;
      day = dayLabel(d.startsAt);
    }
    const link = (
      <Link href={`/${s.slug}`} style={{ display: "block", textDecoration: "none", color: "inherit", border: "1px solid #6B5325", background: "#15120B", borderRadius: 12, padding: "8px 11px", fontSize: 12, margin: "0 0 10px" }}>
        <b style={{ color: "#D9BD79" }}>{ready ? "You can now sign up:" : "Signing up for:"}</b> {s.title} · {day}{ready ? " — tap to finish (24 hours)" : ""}
      </Link>
    );
    return pad ? <div style={{ padding: "10px 16px 0" }}>{link}</div> : link;
  } catch { return null; }
}
