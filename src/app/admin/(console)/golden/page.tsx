import { redirect } from "next/navigation";

/** Golden Cards now live on the Black & Golden Cards page (Golden tab) — 2026-12-06. */
export default function GoldenPage() { redirect("/admin/black-cards?type=gold"); }
