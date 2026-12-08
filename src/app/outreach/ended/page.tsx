import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getViewer } from "@/lib/viewer";
import { endedAssistantFor, recordLockView, NOTICE_SIGNATURE, NOTICE_TITLE } from "@/lib/work-check";

export const metadata = { title: "Nearest", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * What an assistant ended by a work check sees — and the only thing (2026-12-03, owner): a black screen with the notice.
 * No menu, no links, no buttons. Every other door (requireTeamAssistant, destinationFor, fieldActor) sends them here
 * or refuses them. The notice text and logged time were saved at the moment of the check.
 */
export default async function Ended() {
  const v = await getViewer();
  if (!v?.user) redirect("/sign-in");
  const row = await endedAssistantFor(v.user.id);
  if (!row) redirect("/");
  // She signed in and is looking at the notice — save it and tell the owner (2026-12-08).
  const h = await headers();
  if (h.get("next-router-prefetch") !== "1" && h.get("purpose") !== "prefetch") {
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip");
    await recordLockView(row, ip, h.get("user-agent")).catch(() => undefined);
  }
  const paras = (row.endNotice ?? "").split(/\n\n+/).filter(Boolean);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 9999 }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="notice-title" style={{ width: "100%", maxWidth: 520, maxHeight: "100%", overflowY: "auto", background: "#fff", color: "#111", borderRadius: 18, padding: "30px 26px", boxShadow: "0 20px 60px rgba(0,0,0,.6)", fontFamily: "var(--font-body), system-ui, sans-serif" }}>
        <h1 id="notice-title" style={{ margin: "0 0 18px", fontSize: 20, letterSpacing: ".08em", fontWeight: 800, textAlign: "center" }}>{NOTICE_TITLE}</h1>
        {paras.map((p, i) => <p key={i} style={{ margin: "0 0 14px", fontSize: 15.5, lineHeight: 1.55 }}>{p}</p>)}
        <p style={{ margin: "18px 0 0", fontSize: 15.5, fontWeight: 700 }}>{NOTICE_SIGNATURE}</p>
      </div>
    </div>
  );
}
