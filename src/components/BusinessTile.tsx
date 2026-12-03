/** A community supporter's logo, or its initials on an ivory rounded square (2026-12-02). */
export function BusinessTile({ logo, initials, size }: { logo: string | null; initials: string; size: number }) {
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.27), flex: "none" } as const;
  // eslint-disable-next-line @next/next/no-img-element
  if (logo) return <img src={logo} alt="" width={size} height={size} style={{ ...box, objectFit: "cover", background: "#ECE8E1" }} />;
  return <span aria-hidden="true" className="disp" style={{ ...box, display: "flex", alignItems: "center", justifyContent: "center", background: "#ECE8E1", color: "#111", fontWeight: 700, fontSize: Math.round(size * (initials.length > 1 ? 0.34 : 0.4)) }}>{initials}</span>;
}
