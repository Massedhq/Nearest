import { AdminHead } from "@/components/AdminHead";
import { ClassSetupForm } from "@/components/class-series/ClassSetupForm";
import { requireMainOwner } from "@/lib/admin";
import { activeCategories, setupInitial } from "@/lib/class-setup";

export const metadata = { title: "New free class" };
export const dynamic = "force-dynamic";

export default async function NewFreeClass() {
  const { user } = await requireMainOwner({ page: true });
  return (
    <>
      <AdminHead eyebrow="Free classes" title="New free class" />
      <ClassSetupForm userId={user.id} initial={await setupInitial(null)} categories={await activeCategories()} />
    </>
  );
}
