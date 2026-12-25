import { redirect } from "next/navigation";
import { getViewer, destinationFor } from "@/lib/viewer";
import { pendingReveal } from "@/lib/golden";
import { GoldenTicketReveal } from "@/components/GoldenTicketReveal";
import { ClassNote } from "@/components/class-series/ClassNote";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  // Students — owners using Browse & book as customers — and partner clients (bookings with partners only; other
  // student pages send them back to /bookings through requireStudent → destinationFor).
  if (viewer.user?.accountType !== "student" && viewer.user?.accountType !== "customer" && viewer.admin?.role !== "OWNER") redirect(await destinationFor(viewer));
  if (viewer.user?.status === "deactivated") redirect("/");
  // Golden Ticket (2026-12-15, owner): a claimed Golden Card the student hasn't celebrated yet → full-screen confetti reveal, once.
  const ticket = viewer.user?.accountType === "student" ? await pendingReveal(viewer.user.id).catch(() => null) : null;
  const note = viewer.user?.accountType === "student" ? <ClassNote userId={viewer.user.id} pad /> : null; // free class seat held (2026-12-25)
  return <>{note}{children}{ticket && <GoldenTicketReveal id={ticket.id} value={ticket.value} />}</>;
}
