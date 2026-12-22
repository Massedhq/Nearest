"use server";
import { fillFromPassCode, passCodeFrom } from "@/lib/card-tap";

/**
 * Android (Web NFC): the link read off a GRANTED card's chip → the 16-digit number + a short-lived key.
 * The security code never leaves the server; the page shows it as dots.
 */
export async function readCardTap(raw: string): Promise<{ number: string; dots: number; token: string } | { error: string }> {
  const code = passCodeFrom(String(raw ?? "").slice(0, 300));
  if (!code) return { error: "That chip isn't a Nearest GRANTED card. Type the number and code printed on the card instead." };
  const fill = await fillFromPassCode(code);
  return fill ?? { error: "We couldn't find that card. Type the number and code printed on it instead." };
}
