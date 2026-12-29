import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { demoById, demoChoices, demoRequestsList, DEMO_LIMITS } from "@/lib/demo";
import { MAX_PRICE_DOLLARS } from "@/lib/pricing";
import { DemoForm } from "@/components/demo/DemoForm";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { setDemoActive, deleteDemo } from "@/app/admin/demo-actions";
import { TZ } from "@/lib/time";

export const metadata = { title: "Edit demo profile" };
export const dynamic = "force-dynamic";

export default async function EditDemo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { user } = await requireAdmin();
  const { id } = await params;
  const [r, c, reqs] = await Promise.all([demoById(id), demoChoices(), demoRequestsList({ demoId: id })]);
  if (!r) notFound();
  const { msg } = await searchParams;
  const d = r.d;
  return (
    <>
      <AdminHead eyebrow="Marketplace Demo Profiles" title={d.displayName} right={<Link className="link small" href="/admin/demo">← All demo profiles</Link>} />
      {msg && <div className="card ok small" style={{ marginBottom: 12 }}><span>{msg}</span></div>}
      <div className="card" style={{ gap: 10, marginBottom: 14 }}>
        <div className="row between" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <span className="small"><b>{d.active ? "Active — showing on the site" : "Inactive — hidden from the site"}</b><br /><span className="xs muted">{[r.category, r.city].filter(Boolean).join(" · ")}{d.seedKey ? " · one of the first 50" : ""}</span></span>
          <span className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Link className="btn ghost sm" style={{ width: "auto" }} href={`/demo/${d.id}`} target="_blank">Preview as visitors see it</Link>
            <form action={setDemoActive}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="on" value={d.active ? "0" : "1"} /><button className={d.active ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }}>{d.active ? "Deactivate" : "Activate"}</button></form>
            <form action={deleteDemo}><input type="hidden" name="id" value={d.id} /><ConfirmSubmit label="Delete profile" ask="Delete this profile for good?" className="link small" /></form>
          </span>
        </div>
      </div>
      <DemoForm key={d.updatedAt.toISOString()} userId={user.id} cities={c.cities} categories={c.categories} maxPortfolio={DEMO_LIMITS.portfolio} maxServices={DEMO_LIMITS.services} capDollars={MAX_PRICE_DOLLARS}
        initial={{ id: d.id, displayName: d.displayName, businessName: d.businessName, photoUrl: d.photoUrl, cityId: d.cityId, categoryId: d.categoryId, bio: d.bio, specialties: d.specialties, services: d.services, portfolio: d.portfolio, active: d.active }} />
      <div className="card" style={{ gap: 0, marginTop: 14 }}>
        <span className="eyebrow" style={{ paddingBottom: 6 }}>Service requests from this profile · {reqs.length}</span>
        {reqs.length === 0 && <span className="small muted">None yet.</span>}
        {reqs.map((q) => <div key={q.id} className="row between small" style={{ padding: "7px 0", borderTop: "1px solid #1C1C1F", gap: 10 }}><span>{q.serviceName} — {q.name} <span className="muted">{q.email}</span></span><span className="xs muted">{q.createdAt.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" })} · {q.status}</span></div>)}
        {reqs.length > 0 && <Link className="link xs" href="/admin/demo/requests" style={{ marginTop: 8 }}>All requests →</Link>}
      </div>
    </>
  );
}
