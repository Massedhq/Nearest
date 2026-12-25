import { notFound } from "next/navigation";
import { ClassPage, type ClassQuery } from "@/components/class-series/ClassPage";
import { getSeriesForStudents, titleFor } from "@/lib/class-series";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const s = await getSeriesForStudents((await params).slug).catch(() => null);
  return { title: s ? `${titleFor(s, "student")} — complimentary model call` : "Model call", description: "A complimentary model call from Nearest." };
}

/**
 * A free class's STUDENT link: usenearest.com/model-call/<studentSlug> (made from the model call name when the owner
 * saves the class). Students only ever see the model call side here; professionals use /class/<slug>.
 */
export default async function ModelCallLinkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<ClassQuery> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) notFound();
  const series = await getSeriesForStudents(slug);
  if (!series) notFound();
  if (series.status !== "published") {
    const v = await getViewer();
    if (v?.admin?.role !== "OWNER") return <ClassPage series={{ ...series, photos: [], description: null }} q={{}} door="student" />;
  }
  return <ClassPage series={series} q={await searchParams} door="student" />;
}
