import { SignOutButton } from "@clerk/nextjs";
import { BlackCardsHub } from "@/components/BlackCardsHub";
import { requireCardHelper } from "@/lib/black-cards";

export const metadata = { title: "GRANTED Cards" };
export const dynamic = "force-dynamic";

/** The Black Card helper's own login (2026-12-05): only the Black Cards screen + a link to Nearest LIVE. */
export default async function CardTeamPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const type = (await searchParams).type === "gold" ? "gold" : "black";
  const me = await requireCardHelper();
  return (
    <div className="scr">
      <div className="body" style={{ maxWidth: 900, margin: "0 auto", width: "100%", gap: 14 }}>
        <div className="row between" style={{ alignItems: "center", marginTop: 12 }}>
          <div className="col g4"><span className="eyebrow">Nearest</span><h1 className="disp h2" style={{ margin: 0 }}>Black &amp; Golden Cards</h1><span className="small muted">Hi {me.name ?? "there"} — stores, cards and Nearest LIVE.</span></div>
          <SignOutButton redirectUrl="/sign-in"><button className="btn ghost sm" type="button" style={{ width: "auto" }}>Sign out</button></SignOutButton>
        </div>
        <BlackCardsHub role="helper" base="/granted" type={type} />
      </div>
    </div>
  );
}
