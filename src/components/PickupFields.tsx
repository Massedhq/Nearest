const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><label>{label}</label>{children}</div>;

/** Store (pickup) fields, shared by Admin → Card locations and GRANTED Gold & Platinum. */
export function PickupFields({ p }: { p?: { name: string; kind: string; street: string | null; cityName: string | null; zip: string | null; public: boolean; active: boolean } }) {
  return (
    <>
      <div className="grid3">
        <F label="Name"><input name="name" required maxLength={100} defaultValue={p?.name} /></F>
        <F label="Kind"><select name="kind" defaultValue={p?.kind ?? "business"}><option value="business">Business</option><option value="owner">Owner (you hand it out)</option></select></F>
        <F label={p ? "New secret number (blank = keep)" : "Secret number (4–8 digits)"}><input name="pin" type="password" inputMode="numeric" maxLength={8} autoComplete="off" required={!p} /></F>
        <F label="Street"><input name="street" maxLength={160} defaultValue={p?.street ?? ""} /></F>
        <F label="City"><input name="city" list="dfw-cities" required maxLength={80} defaultValue={p?.cityName ?? ""} /></F>
        <F label="ZIP"><input name="zip" maxLength={10} defaultValue={p?.zip ?? ""} /></F>
      </div>
      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <label className="check small"><input type="checkbox" name="public" defaultChecked={p?.public} /> Show on the map (business agreed)</label>
        {p && <label className="check small"><input type="checkbox" name="active" value="off" defaultChecked={!p.active} /> Turn this pickup off</label>}
      </div>
    </>
  );
}
