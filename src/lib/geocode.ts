import "server-only";
import { cityPoint } from "./live/city-coords";

/**
 * Street address → [lng, lat] for the Nearest LIVE map (2026-12-03). U.S. Census geocoder (free, no key); if it can't
 * find the address (or doesn't answer), the city's center is used so the business still shows in the right city.
 * Never used for students — the map only shows businesses and pickups that agreed to be listed.
 */
export async function geocode(street: string | null | undefined, city: string | null | undefined, state = "TX", zip?: string | null): Promise<{ lng: number; lat: number; exact: boolean } | null> {
  if (street && city) {
    try {
      const q = encodeURIComponent(`${street}, ${city}, ${state}${zip ? ` ${zip}` : ""}`);
      const r = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${q}&benchmark=Public_AR_Current&format=json`, { signal: AbortSignal.timeout(6000) });
      if (r.ok) {
        const j = await r.json() as { result?: { addressMatches?: { coordinates: { x: number; y: number } }[] } };
        const m = j.result?.addressMatches?.[0];
        if (m) return { lng: m.coordinates.x, lat: m.coordinates.y, exact: true };
      }
    } catch { /* fall back to the city */ }
  }
  const p = cityPoint(city);
  return p ? { lng: p[0], lat: p[1], exact: false } : null;
}
