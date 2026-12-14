import type { Coordinate } from './tipi';

const RAGGIO_TERRA_KM = 6371;
const rad = (gradi: number) => (gradi * Math.PI) / 180;

/** Distanza ortodromica (haversine) in km. */
export function distanzaKm(a: Coordinate, b: Coordinate): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * RAGGIO_TERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
