import type { Itinerario } from './tipi';

function confronta(a: Itinerario, b: Itinerario): number {
  return Date.parse(a.arrivo_iso) - Date.parse(b.arrivo_iso)
    || a.cambi - b.cambi
    || a.piedi_m - b.piedi_m;
}

function chiave(itinerario: Itinerario): string {
  return JSON.stringify(
    itinerario.tratti.flatMap((t) => (t.tipo === 'mezzo' ? [[t.veicolo, t.linea]] : [])),
  );
}

export function ordina(itinerari: Itinerario[]): Itinerario[] {
  const unici = new Map<string, Itinerario>();
  for (const itinerario of [...itinerari].sort(confronta)) {
    const k = chiave(itinerario);
    if (!unici.has(k)) unici.set(k, itinerario);
  }
  return [...unici.values()].slice(0, 3);
}
