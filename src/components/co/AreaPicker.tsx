import { REGIONS, type RegionId } from "@/lib/co/areas";

type RegionInfo = { id: RegionId; label: string; note: string; ready: number; total: number; claimedBy: { id: string; name: string } | null };

/**
 * An employee's areas (2026-12-21, owner): tick whole regions (North / East / South / West DFW) and/or type single
 * cities. A region that's another employee's area says whose it is — the server refuses a clash.
 */
export function AreaPicker({ regions, checked = [], places = "", employeeId }: { regions: RegionInfo[]; checked?: string[]; places?: string; employeeId?: string }) {
  const list = REGIONS.filter((r) => r.id !== "other").map((r) => regions.find((x) => x.id === r.id) ?? { ...r, ready: 0, total: 0, claimedBy: null });
  return (
    <div className="col g8" style={{ gridColumn: "1 / -1" }}>
      <span className="xs b">Areas</span>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        {list.map((r) => {
          const other = r.claimedBy && r.claimedBy.id !== employeeId ? r.claimedBy : null;
          return (
            <label key={r.id} className="check small" style={{ border: "1px solid #2A2A2D", borderRadius: 12, padding: "8px 10px", alignItems: "flex-start" }}>
              <input type="checkbox" name="regions" value={r.id} defaultChecked={checked.includes(r.id)} disabled={!!other} />
              <span className="col" style={{ gap: 2 }}>
                <span className="b">{r.label}</span>
                <span className="xs muted">{r.note}</span>
                <span className="xs muted">{r.ready} ready of {r.total}</span>
                {other && <span className="xs" style={{ color: "#E3C58A" }}>{other.name}&apos;s area</span>}
              </span>
            </label>
          );
        })}
      </div>
      <label className="col g4 xs">Single cities (comma separated, optional) — Dallas is split into Dallas (North), Dallas (East), Dallas (South)
        <input className="field" name="cities" defaultValue={places} placeholder="Frisco, McKinney, Dallas (North)" />
      </label>
    </div>
  );
}
