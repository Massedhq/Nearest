import { redirect } from "next/navigation";
import { getViewer, ensureOwner, destinationFor } from "@/lib/viewer";

export const dynamic = "force-dynamic";

/**
 * Where the Nearest Pro phone app opens (2026-12-27, owner: "stop opening up in my professionals account").
 * Owners go to Choose workspace; professionals go to their own home (or the side chooser) — same as /go.
 * Lives under /pro so it stays inside the Pro app's scope.
 */
export default async function ProStart() {
  redirect(await destinationFor(await ensureOwner(await getViewer())));
}
