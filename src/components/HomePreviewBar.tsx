import Link from "next/link";
import { HOME_DESIGNS, HOME_DESIGN_LABEL, type HomeDesign } from "@/lib/home-supporters";

/** Shown only to owners previewing a home page design (/?preview=…): back to Admin → Home Page → Page designs, or look at another design. */
export function HomePreviewBar({ design }: { design: HomeDesign }) {
  return (
    <div style={{ position: "sticky", top: 0, zIndex: 60, background: "#FFFFFF", color: "#141414", padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", boxShadow: "0 2px 10px rgba(0,0,0,.25)", fontSize: 13 }}>
      <Link href="/admin/home-designs" style={{ color: "#0E5A3C", fontWeight: 700, textDecoration: "none" }}>← Back to Page designs</Link>
      <span style={{ flex: 1, minWidth: 120 }}>Previewing: <b>{HOME_DESIGN_LABEL[design]}</b></span>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {HOME_DESIGNS.filter((d) => d !== design).map((d) => (
          <Link key={d} href={`/?preview=${d}`} style={{ color: "#141414" }}>{HOME_DESIGN_LABEL[d].split(" (")[0]}</Link>
        ))}
      </span>
    </div>
  );
}
