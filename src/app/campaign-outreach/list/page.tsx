import Link from "next/link";
import { requireEmployee } from "@/lib/co/auth";
import { myList } from "@/lib/co/work";
import { OUTCOMES, OUTCOME_TONE, PARTICIPATION } from "@/lib/co/constants";
import { CoHeader } from "../Header";

export const dynamic = "force-dynamic";

export default async function MyList() {
  const v = await requireEmployee();
  const e = v.employee;
  const list = await myList(e.id);
  return (
    <>
      <CoHeader name={`${e.firstName} ${e.lastName}`} no={e.employeeNo} owner={!!e.adminUserId} />
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h1 style={{ margin: 0 }}>My calling list</h1>
        <p className="muted" style={{ margin: 0 }}>{list.filter((x) => x.done).length} of {list.length} completed.</p>
        <div className="card" style={{ overflowX: "auto" }}>
          <table className="t"><thead><tr><th>#</th><th>Business</th><th>City</th><th>Phone</th><th>Status</th><th /></tr></thead><tbody>
            {list.map((x, i) => (
              <tr key={x.id}>
                <td>{i + 1}</td><td><b>{x.name}</b><div className="xs muted">{x.businessId}</div></td><td>{x.city}</td><td>{x.phone}</td>
                <td><span className={`pill ${OUTCOME_TONE[x.lastOutcome] ?? ""}`}>{x.done ? OUTCOMES[x.lastOutcome] : "Not called yet"}</span>{x.participation !== "none" && <div className="xs muted">{PARTICIPATION[x.participation]}</div>}</td>
                <td><Link href={`/campaign-outreach?b=${x.id}`}>Open</Link></td>
              </tr>
            ))}
          </tbody></table>
        </div>
      </div>
    </>
  );
}
