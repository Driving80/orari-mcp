import { z } from 'zod';
import type { RichiestaParcheggi, RispostaParcheggi } from '../auto/tipi';
import { luogo } from '../strumento';

export const schemaParcheggi = z.object({
  vicino_a: luogo,
  quanti: z.number().int().min(1).max(3).default(3),
});

type Esito = {
  content: { type: 'text'; text: string }[];
  structuredContent?: RispostaParcheggi;
  isError?: boolean;
};

const errore = (text: string): Esito => ({ content: [{ type: 'text', text }], isError: true });

export async function gestisciParcheggi(
  input: unknown,
  cerca: (r: RichiestaParcheggi) => Promise<RispostaParcheggi>,
): Promise<Esito> {
  const letto = schemaParcheggi.safeParse(input);
  if (!letto.success) {
    const { path, message } = letto.error.issues[0];
    return errore(`Ingresso non valido nel campo ${path.join('.') || 'richiesta'}: ${message}`);
  }
  try {
    const risposta = await cerca(letto.data);
    return { content: [{ type: 'text', text: risposta.testo }], structuredContent: risposta };
  } catch (e) {
    const messaggio = (e instanceof Error ? e.message : String(e)).split(/[\r\n]/)[0];
    return errore(`Servizio parcheggi non disponibile: ${messaggio}`);
  }
}
