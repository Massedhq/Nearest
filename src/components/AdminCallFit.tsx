"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { FitEditor } from "@/components/ModelCallPhoto";
import { adminSaveCallFit } from "@/app/admin/call-photo-actions";
import { fitFor, type Fit } from "@/lib/photo-fit";

/** One Model Call's photos with the same editor the professional uses — Admin → Review account → Model Call photos. */
export function AdminCallFit({ callId, proId, photos, fits: start }: { callId: string; proId: string; photos: string[]; fits: Record<string, Fit> | null }) {
  const [fits, setFits] = useState<Record<string, Fit>>(start ?? {});
  return (
    <ActionForm action={adminSaveCallFit} submitLabel="Save photo positions" className="col g16">
      <input type="hidden" name="callId" value={callId} />
      <input type="hidden" name="proId" value={proId} />
      <input type="hidden" name="photoFit" value={JSON.stringify(fits)} />
      {photos.map((u, i) => <FitEditor key={u} url={u} cover={photos[0]} n={i + 1} fit={fitFor(fits, u)} onChange={(f) => setFits((o) => ({ ...o, [u]: f }))} />)}
    </ActionForm>
  );
}
