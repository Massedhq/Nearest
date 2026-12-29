"use client";
import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { saveClass } from "@/app/admin/series-actions";
import { Icon } from "@/components/Icon";
import { US_STATES } from "@/lib/markets";

type DateRow = { id?: string; day: string; checkin: string; start: string; end: string; city: string; state?: string; place: string; pro: string; stu: string; taken?: string; signedUp?: number; locked?: boolean };
type Initial = {
  id?: string; title: string; studentTitle: string; description: string; educatorName: string; educatorTitle: string; learn: string; modelGets: string; beforeNote: string; bringNote: string; studentBring: string; proExpect: string;
  categoryIds: number[]; categoryId: number | null; cityMode: "all" | "some"; cities: string; citiesState?: string; photos: string[]; videoUrl: string;
  sponsored: boolean; included: string; studentIncluded: string; afterClass: string; waiverOn: boolean; showInModelCalls: boolean; eligibility: string;
  bagItems: { name: string; qty: number }[]; bagPrice: string; bagCount: string; bagOn: boolean; dates: DateRow[];
  earlyAccessAt?: string; publicAt?: string;
};

const NEW_DATE: DateRow = { day: "", checkin: "16:00", start: "17:00", end: "19:00", city: "", state: "TX", place: "", pro: "25", stu: "25" };

/**
 * Admin → Free classes: set up a class on ONE screen — details, who sees it, photos + video (uploaded right here),
 * What's included, schedule, waiver, class bag and its dates (+ Add another date; city/address optional). Saving a new
 * class creates its own link automatically.
 */
export function ClassSetupForm({ userId, initial, categories }: { userId: string; initial: Initial; categories: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(saveClass, {});
  const [photos, setPhotos] = useState<string[]>(initial.photos);
  const [video, setVideo] = useState(initial.videoUrl);
  const [busy, setBusy] = useState("");
  const [upErr, setUpErr] = useState("");
  const [cats, setCats] = useState<number[]>(initial.categoryIds);
  const [limitCat, setLimitCat] = useState<number | null>(initial.categoryId);
  const [cityMode, setCityMode] = useState(initial.cityMode);
  const [sponsored, setSponsored] = useState(initial.sponsored);
  const [bag, setBag] = useState(initial.bagItems.length ? initial.bagItems : [{ name: "", qty: 1 }]);
  const [dates, setDates] = useState<DateRow[]>(initial.dates.length ? initial.dates : [{ ...NEW_DATE }]);
  const photoIn = useRef<HTMLInputElement>(null);
  const videoIn = useRef<HTMLInputElement>(null);

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setUpErr("");
    const urls: string[] = [];
    try {
      for (let i = 0; i < files.length && photos.length + urls.length < 8; i++) {
        setBusy(`Uploading photo ${i + 1} of ${files.length}…`);
        const f = files[i];
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const b = await upload(`students/${userId}/class-series/${Date.now()}.${ext}`, f, { access: "public", handleUploadUrl: "/api/blob" });
        urls.push(b.url);
      }
      setPhotos((p) => [...p, ...urls].slice(0, 8));
    } catch (e) { setUpErr((e as Error).message || "Upload failed. Try a JPG or PNG under 15 MB."); }
    finally { setBusy(""); if (photoIn.current) photoIn.current.value = ""; }
  }

  async function addVideo(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setUpErr("");
    const type = f.type || (f.name.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4");
    if (!["video/mp4", "video/quicktime"].includes(type)) { setUpErr("Use an MP4, or a video straight from your phone."); return; }
    if (f.size > 200 * 1024 * 1024) { setUpErr("That video is over 200 MB. Trim it and try again."); return; }
    const secs = await new Promise<number | null>((res) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => res(v.duration); v.onerror = () => res(null); v.src = URL.createObjectURL(f); });
    if (secs !== null && secs > 180.5) { setUpErr(`This video is ${Math.round(secs)} seconds. Class videos can be up to 3 minutes.`); return; }
    try {
      const b = await upload(`students/${userId}/class-video/${Date.now()}.${type === "video/quicktime" ? "mov" : "mp4"}`, f, { access: "public", handleUploadUrl: "/api/blob", contentType: type, onUploadProgress: (p) => setBusy(`Uploading video… ${Math.round(p.percentage)}%`) });
      setVideo(b.url);
    } catch (e) { setUpErr((e as Error).message || "Upload failed. Try again on Wi-Fi."); }
    finally { setBusy(""); if (videoIn.current) videoIn.current.value = ""; }
  }

  const setDate = (i: number, k: keyof DateRow, v: string) => setDates((ds) => ds.map((d, j) => (j === i ? { ...d, [k]: v } : d)));
  const move = (i: number, by: number) => setPhotos((p) => { const n = [...p]; const j = i + by; if (j < 0 || j >= n.length) return p; [n[i], n[j]] = [n[j], n[i]]; return n; });

  return (
    <form action={action} className="col" style={{ gap: 16 }}>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="photos" value={JSON.stringify(photos)} />
      <input type="hidden" name="video" value={video} />
      <input type="hidden" name="categoryIds" value={JSON.stringify(cats)} />
      <input type="hidden" name="categoryId" value={limitCat ?? ""} />
      <input type="hidden" name="bagItems" value={JSON.stringify(bag.filter((b) => b.name.trim()))} />
      <input type="hidden" name="dates" value={JSON.stringify(dates)} />

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">About the class</span>
        <label className="field"><span>Class name (professionals see this)</span><input name="title" defaultValue={initial.title} required maxLength={120} placeholder="The Fluffy Ponytail" /></label>
        <label className="field"><span>Model call name (students see this — must be different)</span><input name="studentTitle" defaultValue={initial.studentTitle} required maxLength={120} placeholder="Signature Fluffy Ponytail" /></label>
        <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ flex: 1 }}><span>Educator name</span><input name="educatorName" defaultValue={initial.educatorName} maxLength={100} /></label>
          <label className="field" style={{ flex: 1 }}><span>Educator title</span><input name="educatorTitle" defaultValue={initial.educatorTitle} maxLength={100} /></label>
        </div>
        <label className="field"><span>Description</span><textarea name="description" defaultValue={initial.description} rows={3} maxLength={3000} /></label>
        <label className="field"><span>What you&apos;ll learn (professionals)</span><textarea name="learn" defaultValue={initial.learn} rows={3} maxLength={3000} /></label>
        <label className="field"><span>About this model call (students)</span><textarea name="modelGets" defaultValue={initial.modelGets} rows={2} maxLength={3000} /></label>
        <label className="field"><span>What to expect from your student model (professionals)</span><textarea name="proExpect" defaultValue={initial.proExpect} rows={3} maxLength={2000} /></label>
        <label className="field"><span>Before you come (students)</span><textarea name="beforeNote" defaultValue={initial.beforeNote} rows={2} maxLength={2000} /></label>
        <label className="field"><span>What to bring (students)</span><textarea name="studentBring" defaultValue={initial.studentBring} rows={2} maxLength={2000} /></label>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Photos and video</span>
        <span className="xs muted">Up to 8 photos of the finished look (the first is the cover) and one video up to 3 minutes. They show whole, never cropped.</span>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {photos.map((p, i) => (
            <div key={p} className="col" style={{ gap: 4, alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p} alt="" style={{ width: 84, height: 84, objectFit: "contain", background: "#111", borderRadius: 10 }} />
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="link xs" onClick={() => move(i, -1)} disabled={i === 0}>←</button>
                <button type="button" className="link xs" onClick={() => setPhotos((x) => x.filter((u) => u !== p))}>Remove</button>
                <button type="button" className="link xs" onClick={() => move(i, 1)} disabled={i === photos.length - 1}>→</button>
              </span>
            </div>
          ))}
        </div>
        <input ref={photoIn} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
        <input ref={videoIn} type="file" accept="video/mp4,video/quicktime,.mp4,.mov" hidden onChange={(e) => addVideo(e.target.files)} />
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {photos.length < 8 && <button type="button" className="btn ghost sm" style={{ width: "auto" }} disabled={!!busy} onClick={() => photoIn.current?.click()}><Icon name="upload" /> Add photos</button>}
          <button type="button" className="btn ghost sm" style={{ width: "auto" }} disabled={!!busy} onClick={() => videoIn.current?.click()}><Icon name="video" /> {video ? "Replace the video" : "Add a video"}</button>
          {video && <button type="button" className="link small" onClick={() => setVideo("")}>Remove video</button>}
        </div>
        {video && <video src={video} controls preload="metadata" style={{ width: 180, borderRadius: 10, background: "#000" }} />}
        {busy && <span className="small">{busy}</span>}
        {upErr && <p className="err">{upErr}</p>}
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Who sees it</span>
        <span className="small">Professionals in these service categories (none ticked = every professional):</span>
        <div className="chips">
          {categories.map((c) => {
            const on = cats.includes(c.id);
            return <button key={c.id} type="button" className={`chip${on ? " on" : ""}`} onClick={() => { const n = on ? cats.filter((x) => x !== c.id) : [...cats, c.id]; setCats(n); if (!n.includes(limitCat ?? -1)) setLimitCat(n[0] ?? null); }}>{c.name}</button>;
          })}
        </div>
        {cats.length > 0 && (
          <label className="field"><span>City limit counts in (5 First In spots per city)</span>
            <select value={limitCat ?? ""} onChange={(e) => setLimitCat(Number(e.target.value))}>{categories.filter((c) => cats.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
        )}
        <div className="row" style={{ gap: 14 }}>
          <label className="check"><input type="radio" name="cityMode" value="all" checked={cityMode === "all"} onChange={() => setCityMode("all")} /> <span>All cities</span></label>
          <label className="check"><input type="radio" name="cityMode" value="some" checked={cityMode === "some"} onChange={() => setCityMode("some")} /> <span>Only these cities</span></label>
        </div>
        {cityMode === "some" && (
          <div className="row" style={{ gap: 8 }}>
            <label className="field" style={{ flex: "0 0 120px" }}><span>State</span>
              <select name="citiesState" defaultValue={initial.citiesState ?? "TX"}>{US_STATES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select>
            </label>
            <label className="field" style={{ flex: 1 }}><span>Cities (semicolon between each)</span><input name="cities" defaultValue={initial.cities} placeholder="Frisco; Plano; Grapevine" /></label>
          </div>
        )}
        <label className="field"><span>Who can be a model</span>
          <select name="eligibility" defaultValue={initial.eligibility}>
            <option value="students">Students only</option>
            <option value="nonstudents">Non-students only</option>
            <option value="everyone">Open to everyone</option>
          </select>
        </label>
        <span className="xs muted">Decides which browsing section lists it (I&apos;m a student / I&apos;m not a student) and who can register as a model. Anyone with the link can still view and share it.</span>
        <label className="check"><input type="checkbox" name="showInModelCalls" defaultChecked={initial.showInModelCalls} /> <span>Show it under Model Calls (students, the browse page, pro Model Calls)</span></label>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">What&apos;s included</span>
        <label className="check"><input type="checkbox" name="sponsored" checked={sponsored} onChange={(e) => setSponsored(e.target.checked)} /> <span><b>Fully sponsored class</b> — shows this list, and that professionals and models don&apos;t need to buy any products or equipment</span></label>
        {sponsored && <label className="field"><span>Professionals see — one per line</span><textarea name="included" defaultValue={initial.included} rows={6} maxLength={3000} /></label>}
        {sponsored && <label className="field"><span>Students see — one per line</span><textarea name="studentIncluded" defaultValue={initial.studentIncluded} rows={4} maxLength={3000} /></label>}
        {!sponsored && <><input type="hidden" name="included" value={initial.included} /><input type="hidden" name="studentIncluded" value={initial.studentIncluded} /></>}
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Schedule</span>
        <span className="xs muted">Check-in and class times are set on each date below. This is what happens after class:</span>
        <label className="field"><span>After class</span><textarea name="afterClass" defaultValue={initial.afterClass} rows={2} maxLength={600} /></label>
      </div>

      <div className="card" style={{ gap: 10 }} id="dates">
        <span className="eyebrow">Dates</span>
        <span className="xs muted">City and address are optional — add them when you know. Anyone already signed up gets the address by email when you add it.</span>
        {dates.map((d, i) => (
          <div key={d.id ?? `n${i}`} className="col" style={{ gap: 8, borderTop: i ? "1px solid rgba(255,255,255,.1)" : undefined, paddingTop: i ? 10 : 0 }}>
            <div className="row between"><span className="b small">Date {i + 1}{d.taken ? <span className="muted"> · {d.taken}</span> : null}</span>
              {/* 2026-12-26 (owner): saved dates can be removed too. Nobody signed up → deleted on Save; people signed up → cancelled on Save and they're emailed. */}
              {(d.id || dates.length > 1) && <button type="button" className="link xs" onClick={() => {
                if (d.id && (d.signedUp ?? 0) > 0 && !window.confirm(`${d.signedUp} ${d.signedUp === 1 ? "person is" : "people are"} signed up for this date. When you save, this date is cancelled and they're emailed so they can pick another date. Remove it?`)) return;
                setDates((ds) => ds.filter((_, j) => j !== i));
              }}>Remove</button>}
            </div>
            <label className="field"><span>Date</span><input type="date" value={d.day} onChange={(e) => setDate(i, "day", e.target.value)} disabled={d.locked} /></label>
            <div className="row" style={{ gap: 8 }}>
              <label className="field" style={{ flex: 1 }}><span>Check-in &amp; before photos</span><input type="time" value={d.checkin} onChange={(e) => setDate(i, "checkin", e.target.value)} disabled={d.locked} /></label>
              <label className="field" style={{ flex: 1 }}><span>Class begins</span><input type="time" value={d.start} onChange={(e) => setDate(i, "start", e.target.value)} disabled={d.locked} /></label>
              <label className="field" style={{ flex: 1 }}><span>Class ends</span><input type="time" value={d.end} onChange={(e) => setDate(i, "end", e.target.value)} disabled={d.locked} /></label>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <label className="field" style={{ flex: 1 }}><span>City (optional)</span><input value={d.city} onChange={(e) => setDate(i, "city", e.target.value)} placeholder="Frisco" disabled={d.locked} /></label>
              <label className="field" style={{ flex: "0 0 120px" }}><span>State</span>
                <select value={d.state ?? "TX"} onChange={(e) => setDate(i, "state", e.target.value)} disabled={d.locked}>{US_STATES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select>
              </label>
              <label className="field" style={{ flex: 2 }}><span>Address (optional, private until signed up)</span><input value={d.place} onChange={(e) => setDate(i, "place", e.target.value)} disabled={d.locked} /></label>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <label className="field" style={{ flex: 1 }}><span>Pro seats</span><input inputMode="numeric" value={d.pro} onChange={(e) => setDate(i, "pro", e.target.value)} disabled={d.locked} /></label>
              <label className="field" style={{ flex: 1 }}><span>Student seats</span><input inputMode="numeric" value={d.stu} onChange={(e) => setDate(i, "stu", e.target.value)} disabled={d.locked} /></label>
            </div>
          </div>
        ))}
        <button type="button" className="btn ghost sm" style={{ width: "auto", alignSelf: "flex-start" }} onClick={() => setDates((ds) => [...ds, { ...(ds[ds.length - 1] ?? NEW_DATE), id: undefined, day: "", taken: undefined, signedUp: undefined, locked: false }])}>+ Add another date</button>
        <span className="xs muted">Removing a date takes effect when you tap Save.</span>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Nearest Classroom early access</span>
        <span className="xs muted">Enrolled Nearest Classroom members can register from &quot;Early access opens&quot;; everyone else from &quot;Public registration opens&quot; (Texas time). Leave both empty to open to everyone as soon as it&apos;s live. Public left empty = {7} days after early access.</span>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <label className="field" style={{ flex: 1, minWidth: 200 }}><span>Early access opens</span><input type="datetime-local" name="earlyAccessAt" defaultValue={initial.earlyAccessAt ?? ""} /></label>
          <label className="field" style={{ flex: 1, minWidth: 200 }}><span>Public registration opens</span><input type="datetime-local" name="publicAt" defaultValue={initial.publicAt ?? ""} /></label>
        </div>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Waiver</span>
        <label className="check"><input type="checkbox" name="waiverOn" defaultChecked={initial.waiverOn} /> <span>Every model signs the class waiver before attending — models 18+ sign their own; a parent or legal guardian signs for models under 18. Registration stays pending until it&apos;s signed, and nobody checks in without it.</span></label>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Class bag (optional, professionals)</span>
        {bag.map((b, i) => (
          <div key={i} className="row" style={{ gap: 8 }}>
            <input value={b.name} onChange={(e) => setBag((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder={i === 0 ? "Item name" : "Add an item…"} style={{ flex: 1 }} maxLength={80} />
            <input value={String(b.qty)} onChange={(e) => setBag((x) => x.map((y, j) => (j === i ? { ...y, qty: Number(e.target.value) || 1 } : y)))} inputMode="numeric" style={{ width: 60 }} />
            {bag.length > 1 && <button type="button" className="link xs" onClick={() => setBag((x) => x.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setBag((x) => [...x, { name: "", qty: 1 }])}>+ Add item</button>
        <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ flex: 1 }}><span>Bag price</span><input name="bagPrice" defaultValue={initial.bagPrice} inputMode="decimal" placeholder="$" /></label>
          <label className="field" style={{ flex: 1 }}><span>How many bags (blank = no limit)</span><input name="bagCount" defaultValue={initial.bagCount} inputMode="numeric" /></label>
        </div>
        <label className="check"><input type="checkbox" name="bagOn" defaultChecked={initial.bagOn} /> <span>Show the bag when professionals sign up</span></label>
      </div>

      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.ok && <p className="ok" role="status">{state.ok}</p>}
      <button className="btn" disabled={pending || !!busy}>{pending ? "Saving…" : initial.id ? "Save changes" : "Save class & make its links"}</button>
      <span className="xs muted">Saving keeps it as a draft. Use Preview to see it as students and pros will, then Publish live.</span>
    </form>
  );
}
