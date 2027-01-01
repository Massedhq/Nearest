import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { pageMeta } from "@/lib/public/meta";
import { homeDesign, isHomeDesign, type HomeDesign } from "@/lib/home-supporters";
import { ClassicHome } from "./_home/classic";
import { PhotoHome } from "./_home/photo";
import { HomePreviewBar } from "@/components/HomePreviewBar";

export const metadata = pageMeta(
  "Nearest — Student Beauty, Wellness & Self-Care Booking Platform",
  "Nearest (usenearest.com) helps high school, college, trade school and online students book independent beauty, grooming, wellness and self-care professionals near them at student-friendly prices.",
  "/",
  { title: { absolute: "Nearest — Student Beauty, Wellness & Self-Care Booking Platform" } },
);

/** Home page: the original design by default; the photo design when the owner switches it on (Admin → Home Page → Page designs). */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const { userId } = await auth();
  const { preview } = await searchParams;
  // Signed-in people go to their app. Owners can look at the home page with ?preview=photo|campus|studio|classic (Admin → Home Page → Page designs).
  if (userId) {
    const v = preview ? await (await import("@/lib/viewer")).getViewer() : null;
    if (!v?.admin) redirect("/go");
    if (isHomeDesign(preview)) return <><HomePreviewBar design={preview} />{show(preview)}</>;
  }
  return show(await homeDesign());
}

function show(d: HomeDesign) {
  return d === "classic" ? <ClassicHome /> : <PhotoHome variant={d} />;
}
