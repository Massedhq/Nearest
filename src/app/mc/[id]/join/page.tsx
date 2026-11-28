import { notFound, redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { TopBar } from "@/components/TopBar";
import { CustomerSignUpForm } from "@/components/CustomerSignUpForm";
import { getClass } from "@/lib/live-classes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your account", robots: { index: false, follow: false } };

/** Quick account (18+, email code, no school or ID) before booking a model call from its share link. */
export default async function ClassJoin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getClass(id);
  if (!c || c.status === "draft") notFound();
  const next = `/book/class/${c.id}`;
  const { userId } = await auth();
  if (userId) redirect(next);
  return (
    <div className="scr">
      <TopBar title="Create your account" back={`/mc/${c.id}`} />
      <div className="body">
        <h1 className="disp h2">Almost there</h1>
        <p className="small muted p">Create a quick account to book {c.modelTitle}. Anyone 18+ — no school or ID needed.</p>
        <div className="lightbox"><CustomerSignUpForm next={next} partnerName={c.modelTitle} /></div>
      </div>
    </div>
  );
}
