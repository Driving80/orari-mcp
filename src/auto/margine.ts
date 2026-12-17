import { conOffset } from './partenze';
import { MARGINE_MINIMO_MIN, MARGINE_QUOTA, type PartenzaPerArrivo } from './tipi';

const MINUTO = 60_000;

export function margineMin(durataMin: number): number {
  return Math.max(MARGINE_MINIMO_MIN, Math.ceil(MARGINE_QUOTA * durataMin));
}

export function conMargine(a: PartenzaPerArrivo, adesso: Date): PartenzaPerArrivo {
  if (a.subito) return a;
  const m = margineMin(a.durata_min);
  const offset = /(Z|[+-]\d{2}:\d{2})$/i.exec(a.partenza_iso)?.[1] ?? 'Z';
  const partenza = Date.parse(a.partenza_iso) - m * MINUTO;
  if (partenza > adesso.getTime()) {
    return { ...a, partenza_iso: conOffset(partenza, offset), margine_min: m };
  }
  return {
    arrivo_iso: a.arrivo_iso,
    partenza_iso: conOffset(adesso.getTime(), offset),
    durata_min: a.durata_min,
    subito: true,
  };
}
