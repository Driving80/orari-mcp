import type { Ambiente, Fetch } from '../tipi';
import type { Consuma, RichiestaAuto, RispostaAuto } from './tipi';

/** Segnaposto del contratto. */
export async function cercaPercorsoAuto(
  r: RichiestaAuto, env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>, consuma: Consuma,
  fetchFn?: Fetch, adesso?: () => Date,
): Promise<RispostaAuto> {
  throw new Error('non implementato');
}
