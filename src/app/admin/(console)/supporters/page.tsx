import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, supporters, supporterInvites } from "@/db";
import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { requireAdmin } from "@/lib/admin";
import { INVITE_DAYS_DEFAULT, STATUS_LABEL, SUPPORTER_STATUSES, inviteLink } from "@/lib/supporters";
import { fmtDate } from "@/lib/time";
import { createSupporterInvite, revokeSupporterInvite, saveExplainerLink, saveExplainerUpload, removeExplainer, setWalkthroughPublished, setHomeSupportersShown, setHomePageDesign } from "@/app/admin/supporter-actions";
import { homeSupportersOn, homeDesign, HOME_DESIGNS, HOME_DESIGN_LABEL } from "@/lib/home-supporters";
import { WalkthroughVideo } from "@/components/WalkthroughVideo";
import { walkthroughPublished } from "@/lib/walkthrough";
import { Uploader } from "@/components/Uploader";
import { explainerEmbed, getExplainerUrl } from "@/lib/supporters";

export const metadata = { title: "Supporters" };
export const dynamic = "force-dynamic";

/** Educator/supporter endorsements: invitations (copy the link and share it yourself) and every submission by status. */
export default async function SupportersAdmin({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { user, role } = await requireAdmin();
  const sp = await searchParams;
  const explainer = await getExplainerUrl();
  const video = explainerEmbed(explainer);
  const walkthroughLive = await walkthroughPublished();
  const homeOn = await homeSupportersOn();
  const design = await homeDesign();
  const [invites, rows] = await Promise.all([
    db.select().from(supporterInvites).orderBy(desc(supporterInvites.createdAt)).limit(200),
    db.select({ id: supporters.id, name: supporters.name, title: supporters.title, organization: supporters.organization, status: supporters.status, submittedAt: supporters.submittedAt, updatedAt: supporters.updatedAt, proposed: sql<boolean>`${supporters.statementProposed} is not null` })
      .from(supporters).orderBy(desc(supporters.updatedAt)),
  ]);
  const now = Date.now();
  const openInvites = invites.filter((i) => i.status === "invited");
  const counts: Record<string, number> = Object.fromEntries(SUPPORTER_STATUSES.map((k) => [k, 0]));
  counts.invited = openInvites.filter((i) => i.expiresAt.getTime() > now).length;
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const filter = sp.status && SUPPORTER_STATUSES.includes(sp.status as (typeof SUPPORTER_STATUSES)[number]) ? sp.status : "";
  const shown = filter && filter !== "invited" ? rows.filter((r) => r.status === filter) : rows;

  return (
    <>
      <AdminHead eyebrow="Educator & supporter endorsements" title="Supporters" />
      {/* 2027-01-01, owner: several home page designs to switch between until one is final. */}
      <div className="card" style={{ gap: 10, marginBottom: 10 }}>
        <span className="small"><b>Home page design: {HOME_DESIGN_LABEL[design]}</b><br /><span className="xs muted">Pick which design everyone sees on usenearest.com. Preview opens any design in a new tab (only you can preview while signed in). Overview → Home page results compares them.</span></span>
        {HOME_DESIGNS.map((d) => (
          <div key={d} className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid #2A2A2D", paddingTop: 8 }}>
            <span className="grow small">{HOME_DESIGN_LABEL[d]}{d === design && <> · <b>showing now</b></>}</span>
            <a className="link small" href={`/?preview=${d}`} target="_blank" rel="noreferrer">Preview</a>
            {d !== design && <form action={setHomePageDesign}><input type="hidden" name="design" value={d} /><button className="btn ghost sm" style={{ width: "auto" }}>Use this design</button></form>}
          </div>
        ))}
      </div>
      {/* 2026-12-31, owner: supporters rows on the home page are off until there are more supporters. */}
      <div className={homeOn ? "card ok" : "card"} style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <span className="grow small"><b>Home page supporters: {homeOn ? "ON" : "OFF"}</b><br /><span className="xs muted">{homeOn ? "Your published educator supporters and community businesses show at the bottom of the home page." : "Hidden from the bottom of the home page. The /supporters page still works. Turn it on when you have more supporters."}</span></span>
        <form action={setHomeSupportersShown}><input type="hidden" name="on" value={homeOn ? "0" : "1"} /><button className={homeOn ? "btn ghost sm" : "btn sm"} style={{ width: "auto" }}>{homeOn ? "Hide from home page" : "Show on home page"}</button></form>
      </div>
      <div className="chips">
        <Link className={`chip${!filter ? " on" : ""}`} href="/admin/supporters">All</Link>
        {SUPPORTER_STATUSES.map((k) => <Link key={k} className={`chip${filter === k ? " on" : ""}`} href={`/admin/supporters?status=${k}`}>{STATUS_LABEL[k]} {counts[k]}</Link>)}
      </div>
      <p className="xs muted p">Only Published records with the supporter&apos;s permission for their statement and name appear on the homepage and /supporters. With none published, the homepage section is hidden. These are separate from student reviews and professional ratings.</p>

      <div className="card" style={{ gap: 10 }}>
        <span className="eyebrow">Invite a supporter</span>
        <span className="xs muted">Creates a private, expiring link to a short form inside Nearest (no account needed). Nothing is sent automatically — copy the link and share it yourself.</span>
        <ActionForm action={createSupporterInvite} submitLabel="Create invitation link" buttonClass="btn sm" className="col g8">
          <input name="label" className="ainput" placeholder="Who it's for (private note, optional)" maxLength={120} />
          <label className="xs muted">Expires after (days)<input name="days" type="number" min={1} max={60} defaultValue={INVITE_DAYS_DEFAULT} className="ainput" style={{ width: 90, marginLeft: 8 }} /></label>
        </ActionForm>
      </div>

      <div className="card" style={{ gap: 10 }}>
        <div className="row between"><span className="eyebrow">Narrated walkthrough on the invitation page</span><span className={`xs b${walkthroughLive ? "" : " muted"}`}>{walkthroughLive ? "PUBLISHED" : "NOT PUBLISHED"}</span></div>
        <span className="xs muted">A 3:29 narrated tour recorded in the real app with demonstration accounts and sample data (no real students, bookings or payments; booking and appointment-day steps are labeled previews). It covers verification, finding pros, after-school hours, prices, Favorites, Model Calls, Bundle my booking, protected payments, check-in, messages, releasing payment, reporting a problem, Connections, invite rewards and the launch campaign. Preview it here. Supporters only see it — above the feedback form — after you publish it. It never plays sound on its own.</span>
        <div style={{ maxWidth: 360 }}><WalkthroughVideo heading="Preview" /></div>
        {role === "OWNER" && (
          <form action={setWalkthroughPublished}>
            <input type="hidden" name="publish" value={walkthroughLive ? "0" : "1"} />
            <button className={`btn sm${walkthroughLive ? " ghost" : ""}`} type="submit">{walkthroughLive ? "Hide it from the invitation page" : "Publish it on the invitation page"}</button>
          </form>
        )}
      </div>

      <div className="card" style={{ gap: 8 }}>
        <span className="eyebrow">Explainer video on the supporter form</span>
        <span className="xs muted">A short video at the top of the form shows what Nearest offers students and parents — so supporters don&apos;t need an account to see it. Upload a video file or paste a YouTube or Vimeo link.</span>
        {video
          ? (video.kind === "video"
            ? <video src={video.src} controls preload="metadata" style={{ width: "100%", maxWidth: 420, borderRadius: 12 }} />
            : <iframe src={video.src} title="Explainer video" style={{ width: "100%", maxWidth: 420, aspectRatio: "16 / 9", border: 0, borderRadius: 12 }} />)
          : <span className="small">No video yet — the form works without one.</span>}
        {role === "OWNER" && (
          <>
            <Uploader userId={user.id} folder="explainer-video" root="students" save={saveExplainerUpload} multiple={false} accept="video/mp4,video/quicktime,video/webm" label={video ? "Replace with a video file (MP4/MOV, up to 200 MB)" : "Upload a video file (MP4/MOV, up to 200 MB)"} />
            <ActionForm action={saveExplainerLink} submitLabel="Use this link" buttonClass="btn ghost sm" className="row g8">
              <input name="url" className="ainput" placeholder="Or paste a YouTube / Vimeo link" defaultValue={video?.kind === "iframe" ? explainer ?? "" : ""} style={{ flex: 1, minWidth: 0 }} />
            </ActionForm>
            {video && <form action={removeExplainer}><button className="link xs" type="submit">Remove the video</button></form>}
          </>
        )}
      </div>

      {(filter === "" || filter === "invited") && (
        <div className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Invitations</span>
          {invites.length === 0 && <span className="small muted">No invitations yet.</span>}
          {invites.map((i) => {
            const expired = i.status === "invited" && i.expiresAt.getTime() <= now;
            const state = i.status === "submitted" ? "Submitted" : i.status === "revoked" ? "Cancelled" : expired ? "Expired" : "Invited";
            return (
              <div key={i.id} className="row small" style={{ gap: 8, flexWrap: "wrap", borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
                <span className="grow"><span className="b">{i.label || "Invitation"}</span> • <span className="tag">{state}</span><br /><span className="xs muted">Created {fmtDate(i.createdAt)} • {i.status === "submitted" && i.usedAt ? `used ${fmtDate(i.usedAt)}` : `expires ${fmtDate(i.expiresAt)}`}</span></span>
                {state === "Invited" && <CopyButton text={inviteLink(i.token)} />}
                {state === "Invited" && <form action={revokeSupporterInvite}><input type="hidden" name="id" value={i.id} /><button className="link xs" type="submit">Cancel</button></form>}
                {i.supporterId && <Link className="link xs" href={`/admin/supporters/${i.supporterId}`}>Open submission</Link>}
              </div>
            );
          })}
        </div>
      )}

      {filter !== "invited" && (
        <div className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Submissions</span>
          {shown.length === 0 && <span className="small muted">Nothing here.</span>}
          {shown.map((r) => (
            <Link key={r.id} href={`/admin/supporters/${r.id}`} className="row small" style={{ gap: 8, textDecoration: "none", color: "inherit", borderTop: "1px solid #1C1C1F", paddingTop: 8 }}>
              <span className="grow"><span className="b">{r.name}</span> — {r.title}, {r.organization}<br /><span className="xs muted">Submitted {fmtDate(r.submittedAt)} • updated {fmtDate(r.updatedAt)}{r.proposed ? " • wording change waiting for supporter" : ""}</span></span>
              <span className={`tag ${r.status === "published" ? "ok" : ["submitted", "needs_correction"].includes(r.status) ? "warn" : ""}`}>{STATUS_LABEL[r.status]}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
