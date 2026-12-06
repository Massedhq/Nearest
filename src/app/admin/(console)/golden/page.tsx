import { AdminHead } from "@/components/AdminHead";
import { ActionForm } from "@/components/ActionForm";
import { requireMainOwner } from "@/lib/admin";
import { goldenLabel, goldenList, goldenValue, GOLDEN_LIMITS, GOLDEN_TOTAL } from "@/lib/golden";
import { newGoldenCode, saveGoldenValue, setGoldenOn } from "@/app/admin/golden-actions";

export const metadata = { title: "GRANTED Golden Cards" };
export const dynamic = "force-dynamic";

const num = (n: string) => n.replace(/(\d{4})(?=\d)/g, "$1 ");
const when = (d: unknown) => (d ? new Date(String(d)).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "—");

/**
 * Admin → Business → Golden Cards (2026-12-05). MAIN OWNER ONLY. The 25 GRANTED Golden Cards: set each card's value while
 * it's unclaimed; claimed cards move to "Claimed cards" with who claimed it, when, the city and when the value ends.
 * Numbers and codes are hidden until you tap Show (for printing).
 */
export default async function GoldenPage() {
  await requireMainOwner({ page: true });
  const list = await goldenList();
  const open = list.filter((g) => g.status !== "claimed");
  const claimed = list.filter((g) => g.status === "claimed");
  return (
    <>
      <AdminHead eyebrow="GRANTED campaigns" title="Golden Cards" />
      <div className="col" style={{ gap: 18 }}>
        <section className="card" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
            <div><div className="h2">{claimed.length} / {GOLDEN_TOTAL}</div><div className="xs muted">Golden Cards collected</div></div>
            <div><div className="h2">{open.filter((g) => g.status === "unclaimed").length}</div><div className="xs muted">Waiting to be found</div></div>
            <div><div className="h2">{open.filter((g) => g.status === "off").length}</div><div className="xs muted">Turned off</div></div>
          </div>
          <p className="small" style={{ margin: 0 }}>Each Golden Card has its own 16-digit number and 4-digit code. A student types them in <b>Cards</b> on their account (the same box as GRANTED vouchers) — one Golden Card per student. Set what each card gives: <b>free services</b> that last a number of months, or a <b>percent off every booking</b> for a number of months or forever. Like every Nearest Card, the professional honors it and it covers the service only (the Deposit/Booking Fee is always paid). A free service uses the professional&apos;s one free service. Nearest LIVE shows only a claimed card&apos;s label (GOLD 07), city and date — never numbers, codes, names or where a card is hidden.</p>
        </section>

        <h3 className="eyebrow">Unclaimed cards ({open.length})</h3>
        {open.map((g) => (
          <section key={g.id} className="card" style={{ gap: 8 }}>
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <span className="b">{goldenLabel(g.seq)} <span className={`tag ${g.status === "off" ? "bad" : "ok"}`}>{g.status === "off" ? "Off" : "Waiting to be found"}</span></span>
              <span className="small">{goldenValue(g)}</span>
            </div>
            <details><summary className="xs link">Show number and code (for printing)</summary>
              <div className="small" style={{ marginTop: 6 }}>Number <b className="num">{num(g.number)}</b> · Code <b className="num">{g.code}</b>{g.failedAttempts > 0 ? <span className="xs muted"> · {g.failedAttempts} wrong code tries</span> : null}</div>
            </details>
            <ActionForm action={saveGoldenValue} submitLabel="Save this card's value" buttonClass="btn sm" className="col g8">
              <input type="hidden" name="id" value={g.id} />
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                <div className="field"><label>It gives</label>
                  <select name="perk" defaultValue={g.perk}><option value="free_services">Free services</option><option value="percent_off">Percent off every booking</option></select></div>
                <div className="field" style={{ maxWidth: 140 }}><label>How many free services</label><input name="freeCount" type="number" min={1} max={GOLDEN_LIMITS.freeMax} defaultValue={g.freeCount} /></div>
                <div className="field" style={{ maxWidth: 120 }}><label>Percent off</label><input name="percent" type="number" min={GOLDEN_LIMITS.percentMin} max={GOLDEN_LIMITS.percentMax} step="1" defaultValue={g.percentBp / 100} /></div>
                <div className="field" style={{ maxWidth: 160 }}><label>How long</label>
                  <select name="length" defaultValue={g.months ? "months" : "forever"}><option value="months">A number of months</option><option value="forever">Forever (percent off only)</option></select></div>
                <div className="field" style={{ maxWidth: 110 }}><label>Months</label><input name="months" type="number" min={1} max={GOLDEN_LIMITS.monthsMax} defaultValue={g.months ?? 12} /></div>
              </div>
              <div className="field"><label>Private note (only you see it)</label><input name="note" maxLength={300} defaultValue={g.note ?? ""} placeholder="Where it's going, who's handing it out…" /></div>
            </ActionForm>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <form action={setGoldenOn}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="to" value={g.status === "off" ? "on" : "off"} /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>{g.status === "off" ? "Turn back on" : "Turn off"}</button></form>
              <form action={newGoldenCode}><input type="hidden" name="id" value={g.id} /><button className="btn ghost sm" type="submit" style={{ width: "auto" }}>Make a new code</button></form>
            </div>
          </section>
        ))}

        <h3 className="eyebrow">Claimed cards ({claimed.length})</h3>
        {claimed.length === 0 && <p className="small muted">No Golden Card has been claimed yet.</p>}
        {claimed.length > 0 && (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="table small">
              <thead><tr><th>Card</th><th>Value</th><th>Claimed by</th><th>City</th><th>Claimed</th><th>Value ends</th></tr></thead>
              <tbody>{claimed.map((g) => (
                <tr key={g.id}>
                  <td className="b">{goldenLabel(g.seq)}</td><td>{goldenValue(g)}</td>
                  <td>{[g.first_name, g.last_name].filter(Boolean).join(" ") || "—"}<div className="xs muted">{String(g.email ?? "")}</div></td>
                  <td>{g.claimedCity ?? "—"}</td>
                  <td>{when(g.claimedAt)}</td>
                  <td>{g.months ? when(g.perkEndsAt) : "Never"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
