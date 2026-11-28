/** "X of N seats left" with a bar — hairdresser side of a Model Call Class. */
export function ClassSeatsBar({ left, total }: { left: number; total: number }) {
  const taken = Math.max(0, total - left);
  const pct = total ? Math.round((taken / total) * 100) : 0;
  return (
    <div className="col g4">
      <span className="small b">{left > 0 ? `${left} of ${total} seats left` : "Class full"}</span>
      <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,.12)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: left > 0 ? "#E3C58A" : "#F2A38F" }} />
      </div>
    </div>
  );
}
