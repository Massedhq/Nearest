import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db, categories, liveClasses } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { LiveClassForm } from "@/components/LiveClassForm";
import { requireMainOwner } from "@/lib/admin";
import { classCounts } from "@/lib/live-classes";
import { fmtDate, fmtTime, money } from "@/lib/time";

export const metadata = { title: "Model Call Classes" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "Draft", published: "Published", cancelled: "Cancelled", done: "Done" };

/** Main owner: hands-on classes. Hairdressers buy seats; once the minimum is in, models book it as a normal Model Call. */
export default async function ClassesAdmin() {
  await requireMainOwner({ page: true });
  const [rows, cats] = await Promise.all([
    db.select().from(liveClasses).orderBy(desc(liveClasses.startsAt)),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort), asc(categories.name)),
  ]);
  const counts = await Promise.all(rows.map((c) => classCounts(c.id)));
  return (
    <>
      <AdminHead eyebrow="Professional Outreach" title="Model Call Classes" />
      <div className="card small" style={{ gap: 6 }}>
        <span className="b">How it works</span>
        <span>1. Create the class and publish it — professionals in the categories you pick see it on Home and in Learn at Nearest. 2. They reserve and pay for a seat. 3. Once the minimum is reached, it opens on Model Calls for models (no class wording) — one model per paid seat. 4. If the minimum isn&apos;t reached by the sign-up date, it&apos;s cancelled and everyone gets Nearest credit.</span>
      </div>
      <div className="acols">
        <div className="card" style={{ gap: 12 }}>
          <span className="eyebrow">Classes ({rows.length})</span>
          {rows.length === 0 && <span className="small muted">No classes yet.</span>}
          {rows.map((c, i) => {
            const k = counts[i];
            return (
              <Link key={c.id} href={`/admin/classes/${c.id}`} className="col g4" style={{ textDecoration: "none", color: "inherit", borderTop: i ? "1px solid rgba(255,255,255,.08)" : undefined, paddingTop: i ? 10 : 0 }}>
                <div className="row between"><span className="b">{c.title}</span><span className={`tag ${c.status === "published" ? "ok" : c.status === "cancelled" ? "bad" : ""}`}>{STATUS[c.status] ?? c.status}</span></div>
                <span className="small muted">{fmtDate(c.startsAt)} · {fmtTime(c.startsAt)} · {c.educatorName}</span>
                <span className="small">Seats {k.seatsPaid}/{c.seats} (min {c.minSeats}) · Models {k.modelsPaid}/{k.seatsPaid} · Collected {money(k.seatCents + k.modelCents)}</span>
              </Link>
            );
          })}
        </div>
        <div className="card" style={{ gap: 12 }}>
          <span className="eyebrow">New class</span>
          <LiveClassForm categories={cats} />
        </div>
      </div>
    </>
  );
}
