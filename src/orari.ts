import type { Ambiente, Fetch, Richiesta, RispostaOrari } from './tipi';

// Provvisorio: l'implementazione arriva con un incarico successivo.
export async function cercaItinerari(
  r: Richiesta,
  env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>,
  fetchFn: Fetch = fetch,
): Promise<RispostaOrari> {
  throw new Error('non implementato');
}
