import { PARTENZE_SCANSIONE_MIN, type DurataA, type Partenza, type PartenzaPerArrivo } from './tipi';

const MINUTO = 60_000;

export async function scansionaPartenze(base: Date, durataAdesso: number, durataA: DurataA): Promise<Partenza[]> {
  const esiti = await Promise.all(PARTENZE_SCANSIONE_MIN.map(async (tra) => {
    const durata = await durataA(new Date(base.getTime() + tra * MINUTO).toISOString());
    return durata === null ? null : { tra_min: tra, durata_min: durata, risparmio_min: durataAdesso - durata };
  }));
  return esiti.filter((p) => p !== null);
}

// RFC 3339 nell'offset dato ('Z' o ±hh:mm), secondi a zero.
export function conOffset(ms: number, offset: string): string {
  const scarto = offset.toUpperCase() === 'Z' ? 0
    : (offset.startsWith('-') ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)));
  return new Date(ms + scarto * MINUTO).toISOString().slice(0, 16) + ':00' + offset;
}

export async function partenzaPerArrivo(
  arrivoIso: string, durataAdesso: number, durataA: DurataA, adesso: Date,
): Promise<PartenzaPerArrivo> {
  const arrivo = Date.parse(arrivoIso);
  const offset = /(Z|[+-]\d{2}:\d{2})$/i.exec(arrivoIso)?.[1] ?? 'Z';
  const risposta = (partenza: number, durata: number, subito = false): PartenzaPerArrivo => ({
    arrivo_iso: conOffset(arrivo, offset), partenza_iso: conOffset(partenza, offset), durata_min: durata, subito,
  });

  const p1 = arrivo - durataAdesso * MINUTO;
  if (p1 <= adesso.getTime()) return risposta(adesso.getTime(), durataAdesso, true);
  const d1 = await durataA(new Date(p1).toISOString());
  if (d1 === null) return { ...risposta(p1, durataAdesso), durata_di_ora: true };
  if (p1 + d1 * MINUTO <= arrivo) {
    if (d1 >= durataAdesso) return risposta(p1, d1);
    const p2 = arrivo - d1 * MINUTO;
    const d2 = await durataA(new Date(p2).toISOString());
    if (d2 !== null && p2 + d2 * MINUTO <= arrivo) return risposta(p2, d2);
    if (d2 !== null) return risposta(arrivo - d2 * MINUTO, d2);
    return risposta(p1, d1);
  }
  const p2 = arrivo - d1 * MINUTO;
  if (p2 <= adesso.getTime()) return risposta(adesso.getTime(), d1, true);
  return risposta(p2, (await durataA(new Date(p2).toISOString())) ?? d1);
}
