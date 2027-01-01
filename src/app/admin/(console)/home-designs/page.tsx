import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireMainOwner } from "@/lib/admin";
import { homeDesign, HOME_DESIGNS, HOME_DESIGN_LABEL } from "@/lib/home-supporters";
import { setHomePageDesign } from "@/app/admin/supporter-actions";

export const metadata = { title: "Page designs" };
export const dynamic = "force-dynamic";

/** Home Page → Page designs (2027-01-01, owner): pick which home page design everyone sees; Preview opens it with a bar back to this page. */
export default async function HomeDesigns() {
  await requireMainOwner({ page: true });
  const design = await homeDesign();
  return (
    <>
      <AdminHead eyebrow="Home Page" title="Page designs" />
      <p className="small muted">Pick which design everyone sees on usenearest.com. Preview opens a design right here — the bar at the top brings you back to this page. <Link className="link" href="/admin/home-stats">Home page results</Link> compares how each design does.</p>
      <div className="card" style={{ gap: 10 }}>
        {HOME_DESIGNS.map((d, i) => (
          <div key={d} className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap", borderTop: i ? "1px solid #2A2A2D" : 0, paddingTop: i ? 10 : 0 }}>
            <span className="grow small">{HOME_DESIGN_LABEL[d]}{d === design && <> · <b>showing now</b></>}</span>
            <Link className="btn ghost sm" style={{ width: "auto" }} href={`/?preview=${d}`}>Preview</Link>
            {d !== design && <form action={setHomePageDesign}><input type="hidden" name="design" value={d} /><button className="btn sm" style={{ width: "auto" }}>Use this design</button></form>}
          </div>
        ))}
      </div>
    </>
  );
}
