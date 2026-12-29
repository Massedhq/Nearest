import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { requireAdmin } from "@/lib/admin";
import { demoChoices, DEMO_LIMITS } from "@/lib/demo";
import { MAX_PRICE_DOLLARS } from "@/lib/pricing";
import { DemoForm } from "@/components/demo/DemoForm";

export const metadata = { title: "New demo profile" };
export const dynamic = "force-dynamic";

export default async function NewDemo() {
  const { user } = await requireAdmin();
  const c = await demoChoices();
  return (
    <>
      <AdminHead eyebrow="Marketplace Demo Profiles" title="Create a demo profile" right={<Link className="link small" href="/admin/demo">← All demo profiles</Link>} />
      <DemoForm userId={user.id} cities={c.cities} categories={c.categories} maxPortfolio={DEMO_LIMITS.portfolio} maxServices={DEMO_LIMITS.services} capDollars={MAX_PRICE_DOLLARS} />
    </>
  );
}
