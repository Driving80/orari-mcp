import type { Coordinate } from '../tipi';
import dati from './ztl-italia.json';

type Anello = [number, number][];                 // [lat, lon]
interface Zona { nome: string; bbox: [number, number, number, number]; anelli: Anello[] }   // bbox: sud, ovest, nord, est

const ZONE = dati.zone as unknown as Zona[];

/** Punto-nel-poligono, regola pari-dispari. */
export function dentroAnello(p: Coordinate, anello: Anello): boolean {
  let dentro = false;
  for (let i = 0, j = anello.length - 1; i < anello.length; j = i++) {
    const [latA, lonA] = anello[i]!;
    const [latB, lonB] = anello[j]!;
    if (latA > p.lat !== latB > p.lat && p.lon < lonA + ((p.lat - latA) / (latB - latA)) * (lonB - lonA)) {
      dentro = !dentro;
    }
  }
  return dentro;
}

export function inZtl(p: Coordinate): boolean {
  return ZONE.some(({ bbox: [sud, ovest, nord, est], anelli }) =>
    p.lat >= sud && p.lat <= nord && p.lon >= ovest && p.lon <= est && anelli.some((a) => dentroAnello(p, a)));
}
