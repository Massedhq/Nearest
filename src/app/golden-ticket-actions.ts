"use server";
import { getViewer } from "@/lib/viewer";
import { markRevealed } from "@/lib/golden";

/** The student saw their Golden Ticket reveal — it won't play again. */
export async function revealGoldenTicket(id: string) {
  const v = await getViewer();
  if (!v?.user || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await markRevealed(v.user.id, id);
}
