import { z } from 'zod';
import type { Richiesta, RispostaOrari } from './tipi';

export const luogo = z.union([z.object({ lat: z.number(), lon: z.number() }), z.string().trim().min(1)]);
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
