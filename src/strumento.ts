import { z } from 'zod';
import type { Richiesta, RispostaOrari } from './tipi';

const coordinateValide = (lat: number, lon: number): { lat: number; lon: number } | null =>
  lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? { lat, lon } : null;

// Riconosce le coordinate scritte dentro un testo: un oggetto JSON con esattamente le chiavi
// lat e lon (numeri finiti), oppure due numeri decimali separati da una virgola.
const coordinateDaTesto = (testo: string): { lat: number; lon: number } | null => {
  const t = testo.trim();
  if (t.startsWith('{')) {
    let valore: unknown;
    try {
      valore = JSON.parse(t);
    } catch {
      return null;
    }
    if (typeof valore === 'object' && valore !== null && !Array.isArray(valore)) {
      const { lat, lon } = valore as Record<string, unknown>;
      if (
        Object.keys(valore).length === 2 &&
        typeof lat === 'number' && Number.isFinite(lat) &&
        typeof lon === 'number' && Number.isFinite(lon)
      ) {
        return coordinateValide(lat, lon);
      }
    }
    return null;
  }
  const numeri = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/.exec(t);
  return numeri ? coordinateValide(Number(numeri[1]), Number(numeri[2])) : null;
};

export const luogo = z
  .union([z.object({ lat: z.number(), lon: z.number() }), z.string().trim().min(1)])
  .transform((valore) => (typeof valore === 'string' ? coordinateDaTesto(valore) ?? valore : valore));
export const dataOra = z.iso.datetime({ offset: true });

export const schemaItinerari = z.object({
  origine: luogo,
  destinazione: luogo,
  partenza: dataOra.optional(),
  arrivo_entro: dataOra.optional(),
  preferenza: z.enum(['veloce', 'meno_cambi', 'meno_piedi']).default('veloce'),
  fonte: z.enum(['auto', 'google', 'transitous']).default('auto'),
});

type Esito = {
  content: { type: 'text'; text: string }[];
  structuredContent?: RispostaOrari;
  isError?: boolean;
};

const errore = (text: string): Esito => ({ content: [{ type: 'text', text }], isError: true });

export async function gestisciItinerari(
  input: unknown,
  cerca: (r: Richiesta) => Promise<RispostaOrari>,
): Promise<Esito> {
  const letto = schemaItinerari.safeParse(input);
  if (!letto.success) {
    const { path, message } = letto.error.issues[0];
    return errore(`Ingresso non valido nel campo ${path.join('.') || 'richiesta'}: ${message}`);
  }
  if (letto.data.partenza && letto.data.arrivo_entro) {
    return errore("Indica l'ora di partenza oppure quella di arrivo, non entrambe.");
  }
  try {
    const risposta = await cerca(letto.data);
    return { content: [{ type: 'text', text: risposta.testo }], structuredContent: risposta };
  } catch (e) {
    const messaggio = (e instanceof Error ? e.message : String(e)).replace(/\s*[\r\n]+\s*/g, ' ');
    return errore(`Servizio orari non disponibile: ${messaggio}`);
  }
}
