import { redirect } from "next/navigation";
import { actsAsStudent } from "@/lib/student-side";
import { getViewer, destinationFor } from "@/lib/viewer";
import { pendingReveal } from "@/lib/golden";
import { GoldenTicketReveal } from "@/components/GoldenTicketReveal";
import { ClassNote } from "@/components/class-series/ClassNote";
import Link from "next/link";
import { hasBothSides } from "@/lib/student-side";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  // Students — owners using Browse & book as customers — and partner clients (bookings with partners only; other
  // student pages send them back to /bookings through requireStudent → destinationFor).
  if (!actsAsStudent(viewer.user) && viewer.user?.accountType !== "customer" && viewer.admin?.role !== "OWNER") redirect(await destinationFor(viewer));
  if (viewer.user?.status === "deactivated") redirect("/");
  // Golden Ticket (2026-12-15, owner): a claimed Golden Card the student hasn't celebrated yet → full-screen confetti reveal, once.
  const ticket = actsAsStudent(viewer.user) ? await pendingReveal(viewer.user!.id).catch(() => null) : null;
  const note = actsAsStudent(viewer.user) ? <ClassNote userId={viewer.user!.id} pad /> : null; // free class seat held (2026-12-25)
  // One login, two sides (2026-12-31): a professional on their Student side can jump back to their business.
  const both = hasBothSides(viewer.user) ? (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 16px", background: "#ECE8E1", color: "#0A0A0A", fontSize: 13, fontWeight: 600 }}>
      <span>Student side</span>
      <Link href="/pro/home" style={{ color: "#0A0A0A", textDecoration: "underline" }}>Switch to my business</Link>
    </div>
  ) : null;
  return <>{both}{note}{children}{ticket && <GoldenTicketReveal id={ticket.id} value={ticket.value} />}</>;
}
