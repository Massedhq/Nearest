import Link from "next/link";
import { AdminHead } from "@/components/AdminHead";
import { CopyText } from "@/components/CopyText";
import { ShareLinks } from "@/components/ShareLinks";
import { requireAdmin, isMainOwner } from "@/lib/admin";
import { SITE_URL, INSTAGRAM_URL, INSTAGRAM_PRO_URL, FACEBOOK_URL, TIKTOK_URL } from "@/lib/public/site";
import { GOOGLE_REVIEW_URL } from "@/lib/supporters";

export const metadata = { title: "All links" };
export const dynamic = "force-dynamic";

type L = { label: string; who: string; path?: string; url?: string; mainOnly?: boolean; inside?: boolean };
type Group = { title: string; note?: string; links: L[] };

/**
 * Every Nearest link in one place (2026-12-20, owner: "a tab for all the links for nearest including this page
 * walkthrough"). Copy + Open on each. Main-owner-only admin pages are hidden from everyone else.
 */
const GROUPS: Group[] = [
  {
    title: "Walkthroughs",
    links: [
      { label: "GRANTED cards walkthrough", who: "Admins — Golden and Black Card, start to finish, with Nearest LIVE beside each step", path: "/admin/walkthrough", inside: true },
    ],
  },
  {
    title: "Public website",
    note: "Anyone can open these.",
    links: [
      { label: "Home page", who: "Everyone", path: "/" },
      { label: "Nearest LIVE", who: "Everyone — the live map (also the card tap address)", path: "/live" },
      { label: "Student vote", who: "Students — Your city. Your choice.", path: "/vote" },
      { label: "GRANTED card page", who: "Students with a printed card or voucher", path: "/card" },
      { label: "Student sign-up", who: "Students", path: "/sign-up" },
      { label: "Professional sign-up", who: "Professionals", path: "/pro/sign-up" },
      { label: "Sign in", who: "Students and partner clients", path: "/sign-in" },
      { label: "For professionals", who: "Professionals", path: "/for-professionals" },
      { label: "Student beauty services", who: "Students and parents", path: "/student-beauty-services" },
      { label: "About Nearest", who: "Everyone", path: "/about-nearest" },
      { label: "Locations", who: "Everyone — city checker", path: "/locations" },
      { label: "FAQ", who: "Everyone", path: "/faq" },
      { label: "Resources", who: "Professionals", path: "/resources" },
      { label: "Supporters", who: "Everyone — educators", path: "/supporters" },
      { label: "Community businesses", who: "Everyone — businesses that support Nearest", path: "/supporters?tab=businesses" },
      { label: "Nearest Partners", who: "Educators and creators — the partner program", path: "/partners" },
      { label: "Contact", who: "Everyone", path: "/contact" },
      { label: "Terms", who: "Everyone", path: "/terms" },
      { label: "Privacy", who: "Everyone", path: "/privacy" },
    ],
  },
  {
    title: "Demos",
    note: "Sample data only.",
    links: [
      { label: "Partner page demo (client view)", who: "Partner prospects", path: "/partners/demo" },
      { label: "Partner page demo (setup)", who: "Partner prospects", path: "/partners/demo/setup" },
      { label: "Sales rep demo", who: "Sales rep prospects", path: "/reps/demo", mainOnly: true },
    ],
  },
  {
    title: "Team sign-ins and workspaces",
    links: [
      { label: "Admin sign-in", who: "Owners and staff", path: "/admin/sign-in" },
      { label: "Professional portal", who: "Professionals and partners", path: "/pro" },
      { label: "Field team workspace", who: "Owner assistants", path: "/outreach" },
      { label: "Campaign Outreach (callers)", who: "Callers — 10-digit access number", path: "/campaign-outreach" },
      { label: "GRANTED card helpers", who: "Black & Golden Card helpers", path: "/granted", mainOnly: true },
      { label: "Sales reps", who: "Sales reps", path: "/rep", mainOnly: true },
      { label: "Lead contributors", who: "Lead contributors", path: "/leads" },
      { label: "Outreach meetings", who: "Professionals booking a meeting", path: "/meet" },
    ],
  },
  {
    title: "How it works guides",
    note: "In-app only — people must be signed in.",
    links: [
      { label: "Student guide", who: "Students", path: "/guide" },
      { label: "Professional guide", who: "Professionals", path: "/pro/guide" },
      { label: "Admin guide", who: "Owners and staff", path: "/admin/guide", inside: true },
      { label: "Field team guide", who: "Owner assistants", path: "/outreach/guide" },
      { label: "Sales rep guide", who: "Sales reps", path: "/rep/guide", mainOnly: true },
    ],
  },
  {
    title: "Social and reviews",
    links: [
      { label: "Instagram", who: "Everyone", url: INSTAGRAM_URL },
      { label: "Instagram for professionals", who: "Professionals", url: INSTAGRAM_PRO_URL },
      { label: "Facebook", who: "Everyone", url: FACEBOOK_URL },
      { label: "TikTok", who: "Everyone", url: TIKTOK_URL },
      { label: "Google review", who: "Supporters", url: GOOGLE_REVIEW_URL },
    ],
  },
];

export default async function AllLinks() {
  const a = await requireAdmin();
  const main = await isMainOwner(a.user.id);
  const groups = GROUPS.map((g) => ({ ...g, links: g.links.filter((l) => main || !l.mainOnly) })).filter((g) => g.links.length);
  return (
    <>
      <AdminHead eyebrow="Links" title="All links" />
      <p className="xs muted p">Every Nearest link in one place. Copy sends the full address; Open opens it here.</p>
      <ShareLinks userId={a.user.id} compact />
      {groups.map((g) => (
        <section key={g.title} className="card" style={{ gap: 10 }}>
          <div className="col" style={{ gap: 2 }}>
            <b className="h3">{g.title}</b>
            {g.note && <span className="xs muted">{g.note}</span>}
          </div>
          {g.links.map((l) => {
            const full = l.url ?? `${SITE_URL}${l.path}`;
            const open = l.inside ? l.path! : full;
            return (
              <div key={l.label} className="row" style={{ gap: 10, flexWrap: "wrap", borderTop: "1px solid #1C1C1F", paddingTop: 10 }}>
                <div className="col" style={{ gap: 2, flex: "1 1 260px", minWidth: 0 }}>
                  <span className="small b">{l.label}</span>
                  <span className="xs muted">{l.who}</span>
                  <span className="xs" style={{ overflowWrap: "anywhere", color: "#D8D2C6" }}>{full}</span>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <CopyText text={full} />
                  {l.inside
                    ? <Link className="btn sm" style={{ width: "auto" }} href={open}>Open</Link>
                    : <a className="btn sm" style={{ width: "auto" }} href={open} target="_blank" rel="noreferrer">Open</a>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
