import Link from "next/link";
import { signOut } from "./actions";
import { SaveToPhone } from "@/components/SaveToPhone";

export function HubHeader({ name, no }: { name: string; no: string }) {
  return (
    <>
      <header className="hdr" style={{ flexWrap: "wrap" }}>
        <Link href="/hub" className="mark" style={{ textDecoration: "none" }}>nearest.</Link>
        <span className="b">Hub</span>
        <span style={{ flex: 1 }} />
        <nav className="row sm" aria-label="Hub">
          <Link href="/hub">Schools</Link><Link href="/hub/school/new">Add a school</Link><Link href="/hub/suggestions">Suggestion box</Link>
        </nav>
        <span className="sm muted">{name} · {no}</span>
        <form action={signOut}><button className="btn ghost sm" type="submit">Log out</button></form>
      </header>
      <div className="wrap" style={{ paddingBottom: 0 }}><SaveToPhone name="Nearest Hub" accent="#10271D" /></div>
    </>
  );
}
