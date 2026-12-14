import type { Consuma, RichiestaParcheggi, RispostaParcheggi } from '../auto/tipi';
import type { Ambiente, Fetch } from '../tipi';

/** Segnaposto del contratto. */
export async function cercaParcheggiRisposta(
  r: RichiestaParcheggi, env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>, consuma: Consuma, fetchFn?: Fetch,
): Promise<RispostaParcheggi> {
  throw new Error('non implementato');
}
