import { redirect } from "next/navigation";

/** The first class's old link (2026-12-25) — every class now lives at /class/<slug>. */
export default function OldFluffyLink() {
  redirect("/class/fluffy-ponytail");
}
