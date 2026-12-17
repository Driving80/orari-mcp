import { z } from 'zod';
import { dataOra, luogo } from '../strumento';
import { SOSTA_MAX_MIN, TAPPE_MAX, type Evita, type Ordine, type RichiestaAuto, type RispostaAuto } from './tipi';

export const schemaAuto = z.object({
  origine: luogo,
  destinazione: luogo,
  partenza: dataOra.optional(),
  arrivo_entro: dataOra.optional(),
  evita: z
    .array(z.enum(['pedaggi', 'autostrade', 'traghetti'] satisfies Evita[]))
    .default([])
    .transform((v) => [...new Set(v)]),
  confronta_partenze: z.boolean().default(false),
  tappe: z
    .array(
      z.object({
        luogo,
        sosta_min: z.number().int().min(0).max(SOSTA_MAX_MIN).default(0),
      }),
    )
    .min(1)
    .max(TAPPE_MAX)
    .optional(),
  ordine: z.enum(['fisso', 'migliore'] satisfies Ordine[]).optional(),
});

type Esito = {
  content: { type: 'text'; text: string }[];
  structuredContent?: RispostaAuto;
  isError?: boolean;
};

const errore = (text: string): Esito => ({ content: [{ type: 'text', text }], isError: true });

export async function gestisciAuto(
  input: unknown,
  cerca: (r: RichiestaAuto) => Promise<RispostaAuto>,
  adesso: () => Date = () => new Date(),
): Promise<Esito> {
  const letto = schemaAuto.safeParse(input);
  if (!letto.success) {
    const { path, message } = letto.error.issues[0];
    return errore(`Ingresso non valido nel campo ${path.join('.') || 'richiesta'}: ${message}`);
  }
  const { partenza, arrivo_entro, confronta_partenze, tappe } = letto.data;
  if (tappe && confronta_partenze) {
    return errore('Il confronto delle partenze non vale con le tappe: chiedilo senza tappe.');
  }
  if (partenza && arrivo_entro) {
    return errore("Indica l'ora di partenza oppure quella di arrivo, non entrambe.");
  }
  if (confronta_partenze && arrivo_entro) {
    return errore("Chiedi la partenza migliore oppure l'orario di arrivo, non entrambi.");
  }
  if (partenza && Date.parse(partenza) < adesso().getTime() - 60_000) {
    return errore("L'ora di partenza è già passata.");
  }
  try {
    const risposta = await cerca(letto.data);
    return { content: [{ type: 'text', text: risposta.testo }], structuredContent: risposta };
  } catch (e) {
    const messaggio = (e instanceof Error ? e.message : String(e)).split(/[\r\n]/)[0];
    return errore(`Servizio percorsi in auto non disponibile: ${messaggio}`);
  }
}
