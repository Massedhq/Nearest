import Link from "next/link";
import { signOut } from "./actions";

export function CoHeader({ name, no }: { name: string; no: string }) {
  return (
    <header className="hdr">
      <Link href="/campaign-outreach" className="mark" style={{ textDecoration: "none" }}>nearest.</Link>
      <span className="b">Campaign Outreach</span>
      <span style={{ flex: 1 }} />
      <nav className="row sm" aria-label="Workspace">
        <Link href="/campaign-outreach">Workspace</Link><Link href="/campaign-outreach/list">My list</Link><Link href="/campaign-outreach/follow-ups">Follow-ups</Link>
      </nav>
      <span className="sm muted">{name} · {no}</span>
      <form action={signOut}><button className="btn ghost" type="submit" style={{ padding: "7px 12px" }}>Log out</button></form>
    </header>
  );
}
