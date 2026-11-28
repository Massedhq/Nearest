import { ActionForm } from "@/components/ActionForm";
import { createClass, updateClass } from "@/app/admin/class-actions";
import type { LiveClass } from "@/lib/live-classes";

/** Chicago date (yyyy-mm-dd) and time (HH:MM) for a stored UTC time — form defaults. */
function parts(d: Date | null | undefined) {
  if (!d) return { date: "", time: "" };
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
}
const dollars = (c: number | null | undefined) => (c == null ? "" : String(c / 100));

/** Model Call Class setup (main owner). The same form creates and edits; prices lock once people have paid. */
export function LiveClassForm({ c, categories, cityName, audienceCities, paid }: {
  c?: LiveClass; categories: { id: number; name: string }[]; cityName?: string; audienceCities?: string; paid?: boolean;
}) {
  const start = parts(c?.startsAt), end = parts(c?.endsAt), close = parts(c?.signupClosesAt);
  return (
    <ActionForm action={c ? updateClass : createClass} submitLabel={c ? "Save changes" : "Create class (draft)"} className="col g12">
      {c && <input type="hidden" name="id" value={c.id} />}
      <span className="eyebrow">For hairdressers</span>
      <label className="field"><span>Class name (hairdressers see this)</span><input name="title" required maxLength={120} defaultValue={c?.title ?? ""} placeholder="Sleek Ponytail Masterclass" /></label>
      <div className="row g8" style={{ flexWrap: "wrap" }}>
        <label className="field grow"><span>Educator</span><input name="educatorName" required maxLength={100} defaultValue={c?.educatorName ?? ""} /></label>
        <label className="field grow"><span>Educator title (optional)</span><input name="educatorTitle" maxLength={100} defaultValue={c?.educatorTitle ?? ""} placeholder="Celebrity stylist" /></label>
      </div>
      <label className="field"><span>What they&apos;ll learn</span><textarea name="description" rows={4} maxLength={3000} defaultValue={c?.description ?? ""} /></label>

      <span className="eyebrow">Who sees it</span>
      <div className="col g4">
        <span className="small b">Professionals in these categories</span>
        <div className="row g8" style={{ flexWrap: "wrap" }}>
          {categories.map((k) => (
            <label key={k.id} className="check small" style={{ gap: 6 }}><input type="checkbox" name="cat" value={k.id} defaultChecked={c ? c.categoryIds.includes(k.id) : k.name === "Hair"} /> {k.name}</label>
          ))}
        </div>
      </div>
      <div className="col g4">
        <label className="check small"><input type="radio" name="cityScope" value="all" defaultChecked={!c?.cityIds?.length} /> All cities</label>
        <label className="check small"><input type="radio" name="cityScope" value="chosen" defaultChecked={!!c?.cityIds?.length} /> Only these cities</label>
        <label className="field"><span>Cities, separated by commas</span><input name="cities" maxLength={1000} defaultValue={audienceCities ?? ""} placeholder="Frisco, Plano, McKinney" /></label>
      </div>
      <label className="check small"><input type="checkbox" name="notify" defaultChecked={c ? c.notify : true} /> When I publish, also email them (they always get an in-app notice and see it on Home)</label>

      <span className="eyebrow">When and where</span>
      <div className="row g8" style={{ flexWrap: "wrap" }}>
        <label className="field grow"><span>Date</span><input type="date" name="date" required defaultValue={start.date} /></label>
        <label className="field"><span>Starts</span><input type="time" name="start" required defaultValue={start.time} /></label>
        <label className="field"><span>Ends</span><input type="time" name="end" required defaultValue={end.time} /></label>
      </div>
      <div className="row g8" style={{ flexWrap: "wrap" }}>
        <label className="field grow"><span>City</span><input name="city" required maxLength={80} defaultValue={cityName ?? ""} placeholder="Frisco" /></label>
        <label className="field"><span>Minutes per model</span><input type="number" name="minutes" min={15} max={600} required defaultValue={c?.serviceMinutes ?? 120} /></label>
      </div>
      <label className="field"><span>Address (private — shown only to people who paid, on the day)</span><input name="place" maxLength={200} defaultValue={c?.place ?? ""} /></label>

      <span className="eyebrow">Seats and prices</span>
      {paid && <span className="xs muted">People have paid, so the prices and the minimum stay as they are. You can still add seats.</span>}
      <div className="row g8" style={{ flexWrap: "wrap" }}>
        <label className="field"><span>Hairdresser seats</span><input type="number" name="seats" min={1} max={200} required defaultValue={c?.seats ?? 25} /></label>
        <label className="field"><span>Minimum to run</span><input type="number" name="minSeats" min={1} max={200} required defaultValue={c?.minSeats ?? 10} readOnly={paid} /></label>
        <label className="field"><span>Seat price ($)</span><input name="seatPrice" inputMode="decimal" required defaultValue={dollars(c?.seatPriceCents) || "150"} readOnly={paid} /></label>
        <label className="field"><span>Sign-up closes</span><input type="date" name="closes" required defaultValue={close.date} /></label>
      </div>
      <span className="xs muted">If fewer than the minimum sign up by the close date, the class is cancelled and every seat comes back as Nearest credit.</span>

      <span className="eyebrow">For models (no class wording — this is what models see)</span>
      <label className="field"><span>Model call name</span><input name="modelTitle" required maxLength={80} defaultValue={c?.modelTitle ?? ""} placeholder="Sleek Ponytail" /></label>
      <div className="row g8" style={{ flexWrap: "wrap" }}>
        <label className="field grow"><span>Price — bring your own hair ($)</span><input name="priceOwn" inputMode="decimal" required defaultValue={dollars(c?.priceOwnCents) || "35"} readOnly={paid} /></label>
        <label className="field grow"><span>Price — hair included ($)</span><input name="priceHair" inputMode="decimal" required defaultValue={dollars(c?.priceHairCents) || "60"} readOnly={paid} /></label>
      </div>
      <label className="field"><span>About this model call</span><textarea name="modelAbout" rows={3} maxLength={2000} defaultValue={c?.modelAbout ?? ""} /></label>
      <label className="field"><span>Bring your own hair — what to bring</span><input name="ownHairNote" maxLength={300} defaultValue={c?.ownHairNote ?? ""} placeholder="2 packs of 30-inch straight braiding hair" /></label>
      <label className="field"><span>Before you come</span><textarea name="prepNote" rows={2} maxLength={600} defaultValue={c?.prepNote ?? ""} placeholder="Wash and fully dry your hair. No oils." /></label>
      <label className="field"><span>Anything else to bring (optional)</span><input name="bringNote" maxLength={600} defaultValue={c?.bringNote ?? ""} /></label>
    </ActionForm>
  );
}
