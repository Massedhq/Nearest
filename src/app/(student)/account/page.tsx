import { RelayBanner } from "@/components/RelayBanner";
import { actsAsStudent } from "@/lib/student-side";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { Icon } from "@/components/Icon";
import { Tabs } from "@/components/Tabs";
import { displayName, initials } from "@/lib/viewer";
import { requireStudent, schoolArea, isAlumni } from "@/lib/student";
import { headers } from "next/headers";
import { InviteFriends } from "@/components/InviteFriends";
import { ensureInviteCode, inviteSummary } from "@/lib/student-invites";
import { getViewer } from "@/lib/viewer";
import { DeleteMyAccount } from "@/components/DeleteMyAccount";
import { selfDeleteBlocker } from "@/lib/accounts";
import { MyClass } from "@/components/class-series/ClassSeriesCard";
import { ClassroomSection } from "@/components/classroom/ClassroomSection";

export const metadata = { title: "Account" };

export default async function Account() {
  // Partner clients (book partners only): name, sign out, delete account.
  const me = await getViewer();
  if (me?.user?.accountType === "customer") return <CustomerAccount u={me.user} />;
  const { user: u, profile } = await requireStudent();
  const isOwner = (await getViewer())?.admin?.role === "OWNER";
  const area = profile.schoolId ? await schoolArea(profile.schoolId) : null;
  const verified = profile.verificationStatus === "verified";
  // Invite friends: verified students get their own link; both students get $5 when the friend is verified.
  const inviteCode = verified && actsAsStudent(u) ? await ensureInviteCode(u.id) : null;
  const h = await headers();
  const inviteLink = inviteCode ? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/?friend=${inviteCode}` : null;
  const invites = inviteCode ? await inviteSummary(u.id) : null;
  // Launch campaign entry point (not shown while the campaign is still a draft, unless they're already in it).
  const { getCampaign, entryFor, effectiveStatus, STATUS_LABEL, creditLabel, rewardCreditCents } = await import("@/lib/campaign");
  const credit = creditLabel(await rewardCreditCents());
  const [camp, myEntry] = await Promise.all([getCampaign(), entryFor(u.id)]);
  const campaign = myEntry || camp.status !== "draft" ? { entry: Boolean(myEntry), label: myEntry ? STATUS_LABEL[effectiveStatus(myEntry)] : "", status: myEntry ? effectiveStatus(myEntry) : "" } : null;
  const approved = campaign && ["approved", "redeemed"].includes(campaign.status) && !myEntry?.rewardBookingId;
  return (
    <div className="scr">
      <div className="top"><span className="sp" /><div className="t">Account</div><span className="sp" /></div>
      <div className="body">
        <div className="row">
          <div className="avatar lg">{initials(u)}</div>
          <div className="col g4">
            <span className="disp h2">{displayName(u)}</span>
            <span className={`badge${verified ? "" : " mute"}`}><Icon name="shield" size="s" /> {verified ? (isAlumni(profile) ? "Nearest Alumni" : "Verified Student") : profile.schoolEmailVerifiedAt ? "Temporary access — verification pending" : "Verification in progress"}</span>
            {area && <span className="xs muted">{area.school}{profile.graduationYear ? ` • Class of ${profile.graduationYear}` : ""}</span>}
          </div>
        </div>
        <RelayBanner userId={u.id} audience="student" />
        <MyClass userId={u.id} />
        <ClassroomSection userId={u.id} kind="model" />
        {campaign && (
          <Link className={`card${approved ? " ok" : ""}`} href={approved ? "/credits" : "/campaign"} style={{ textDecoration: "none", color: "inherit", gap: 4 }}>
            <span className="eyebrow">{approved ? "Your campaign reward" : campaign.entry ? "Your campaign" : "Join the campaign"}</span>
            <span className="small">{approved
              ? `Approved — ${credit} in Nearest credit is in your account. Use it toward any service you book.`
              : campaign.entry ? `Your campaign: ${campaign.label}` : `Optional: complete the seven-day profile-picture promotion to earn ${credit} in Nearest credit.`}</span>
            <span className="btn sm" style={{ alignSelf: "flex-start" }}>{approved ? "See my credit" : campaign.entry ? "Open my campaign" : "See the campaign directions"}</span>
          </Link>
        )}
        {inviteLink && invites && <InviteFriends link={inviteLink} joined={invites.joined} verified={invites.verified} available={invites.available} />}
        <div className="card small">
          <div className="row between"><span className="muted">Email</span><span>{u?.email ?? "—"}</span></div>
        </div>
        <div className="col" style={{ gap: 0 }}>
          <Link className="item" href="/bookings"><Icon name="cal" /><span className="grow">My appointments</span><Icon name="right" size="s" /></Link>
          {isOwner && <Link className="item" href="/workspace"><Icon name="switch" /><span className="grow">Switch workspace</span><Icon name="right" size="s" /></Link>}
          <Link className="item" href="/connections"><Icon name="users" /><span className="grow">Connections</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/favorites"><Icon name="heart" /><span className="grow">Favorites</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/credits"><Icon name="wallet" /><span className="grow">My credits</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/cards"><Icon name="wallet" /><span className="grow">Cards &amp; activations</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/notifications"><Icon name="bell" /><span className="grow">Notifications</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/verify/access"><Icon name="hand" /><span className="grow">Communication preferences</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/guide"><Icon name="sparkle" /><span className="grow">How Nearest works</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/terms"><Icon name="file" /><span className="grow">Terms of Service</span><Icon name="right" size="s" /></Link>
          <Link className="item" href="/privacy"><Icon name="lock" /><span className="grow">Privacy Policy</span><Icon name="right" size="s" /></Link>
        </div>
        {!isOwner && <DeleteMyAccount blocked={await selfDeleteBlocker(u.id)} />}
        <SignOutButton redirectUrl="/"><button className="btn ghost" type="button">Sign out</button></SignOutButton>
      </div>
      <Tabs kind="student" active="Account" />
    </div>
  );
}

async function CustomerAccount({ u }: { u: NonNullable<NonNullable<Awaited<ReturnType<typeof getViewer>>>["user"]> }) {
  const blocker = await selfDeleteBlocker(u.id);
  return (
    <div className="scr">
      <div className="top"><span className="sp" /><div className="t">Account</div><span className="sp" /></div>
      <div className="body">
        <div className="row">
          <div className="avatar lg">{initials(u)}</div>
          <div className="col g4"><span className="disp h2">{displayName(u)}</span><span className="small muted">{u.email}</span></div>
        </div>
        <div className="card small"><span>Your account books Nearest Partners from their own pages. Your bookings, messages and receipts are in Bookings.</span></div>
        <ClassroomSection userId={u.id} kind="model" />
        <SignOutButton redirectUrl="/"><button className="btn ghost" type="button">Sign out</button></SignOutButton>
        <DeleteMyAccount blocked={blocker} />
      </div>
      <Tabs kind="customer" active="Account" />
    </div>
  );
}
