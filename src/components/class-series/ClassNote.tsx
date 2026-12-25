import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, classDates, classSeries } from "@/db";
import { myActiveHolds, readClassCookie, dayLabel, classPath, titleFor } from "@/lib/class-series";

/**
 * Small "Signing up for: <class> · Sun, Jan 11" note — on the sign-up pages (from the class cookie) and, while a seat
 * is held or waiting for the sign-up, at the top of the student / pro pages.
 */
export async function ClassNote({ userId, pad }: { userId?: string | null; pad?: boolean }) {
  try {
    let title: string | null = null, href = "/", day: string | null = null, ready = false;
    if (userId) {
      const h = (await myActiveHolds(userId)).find((x) => x.h.status === "held" || x.h.status === "ready");
      if (!h) return null;
      title = titleFor(h.s, h.h.side); href = classPath(h.s, h.h.side); day = dayLabel(h.d.startsAt); ready = h.h.status === "ready";
    } else {
      const c = await readClassCookie();
      if (!c || c.w || !c.d) return null;
      const d = await db.query.classDates.findFirst({ where: eq(classDates.id, c.d) });
      const s = d ? await db.query.classSeries.findFirst({ where: eq(classSeries.id, d.seriesId) }) : null;
      if (!d || !s) return null;
      title = titleFor(s, c.s); href = classPath(s, c.s); day = dayLabel(d.startsAt);
    }
    const link = (
      <Link href={href} style={{ display: "block", textDecoration: "none", color: "inherit", border: "1px solid #6B5325", background: "#15120B", borderRadius: 12, padding: "8px 11px", fontSize: 12, margin: "0 0 10px" }}>
        <b style={{ color: "#D9BD79" }}>{ready ? "You can now sign up:" : "Signing up for:"}</b> {title} · {day}{ready ? " — tap to finish (24 hours)" : ""}
      </Link>
    );
    return pad ? <div style={{ padding: "10px 16px 0" }}>{link}</div> : link;
  } catch { return null; }
}
