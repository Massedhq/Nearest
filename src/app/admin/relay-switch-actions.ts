"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMainOwner } from "@/lib/admin";
import { setRelayOn } from "@/lib/relay-switch";
import { logActivity } from "@/lib/log";

/** Main owner: turn the GRANTED Black & Golden Card campaign on or off (nothing is deleted either way). */
export async function setRelaySwitch(form: FormData) {
  const { user } = await requireMainOwner();
  const on = form.get("on") === "1";
  const was = await setRelayOn(on, user.id);
  await logActivity({ actorUserId: user.id, action: "granted.relay_switch", targetType: "setting", after: { on, was } });
  for (const p of ["/admin/black-cards", "/live", "/cards", "/account"]) revalidatePath(p);
  redirect(`/admin/black-cards?msg=${encodeURIComponent(on ? "The GRANTED card campaign is ON. Nearest LIVE and card taps work again." : "The GRANTED card campaign is OFF. Rewards already on accounts still work.")}`);
}
