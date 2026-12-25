import { notFound } from "next/navigation";
import { ClassPage, type ClassQuery } from "@/components/class-series/ClassPage";
import { getSeries } from "@/lib/class-series";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const s = await getSeries((await params).slug).catch(() => null);
  return { title: s ? `${s.title} — free hands-on class` : "Class", description: s?.description ?? "A free hands-on class from Nearest." };
}

/** A free class's PROFESSIONAL link: usenearest.com/class/<slug> (made automatically when the owner saves the class). Students have their own link, /model-call/<studentSlug>. */
export default async function ClassLinkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<ClassQuery> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) notFound();
  const series = await getSeries(slug);
  if (!series) notFound();
  // Drafts are visible only to owners (everyone else sees "Registration opens soon").
  if (series.status !== "published") {
    const v = await getViewer();
    if (v?.admin?.role !== "OWNER") return <ClassPage series={{ ...series, photos: [], description: null }} q={{}} door="pro" />;
  }
  return <ClassPage series={series} q={await searchParams} door="pro" />;
}
