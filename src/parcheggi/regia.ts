import type { Consuma, MotivoFallimento, RichiestaParcheggi, RispostaParcheggi } from '../auto/tipi';
import type { Ambiente, Fetch } from '../tipi';
import { formattaParcheggi } from './formato';
import { cercaParcheggi, chiamatePlaces } from './places';

const AL_LIMITE = 'Servizio orari al limite per oggi';

const componi = (senzaTesto: Omit<RispostaParcheggi, 'testo'>): RispostaParcheggi =>
  ({ ...senzaTesto, testo: formattaParcheggi(senzaTesto) });

const guasto = (avviso: string) => componi({ parcheggi: [], avvisi: [avviso], attribuzione: '' });

function avvisoDi(motivo: Exclude<MotivoFallimento, 'vuoto'>, dettaglio: string): string {
  if (motivo === 'configurazione') return `Servizio orari: ${dettaglio}`;
  return motivo === 'quota' ? AL_LIMITE : 'Servizio orari non disponibile';
}

export async function cercaParcheggiRisposta(
  r: RichiestaParcheggi, env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>, consuma: Consuma, fetchFn: Fetch = fetch,
): Promise<RispostaParcheggi> {
  if (!(await consuma('places', chiamatePlaces(r)))) return guasto(AL_LIMITE);

  const inizio = Date.now();
  const esito = await cercaParcheggi(r, env.GOOGLE_MAPS_KEY, fetchFn);
  // Nei log mai luoghi, coordinate o testi.
  console.log(JSON.stringify({ fonte: 'google-places', esito: esito.ok ? 'ok' : esito.motivo, ms: Date.now() - inizio }));

  if (!esito.ok && esito.motivo !== 'vuoto') return guasto(avvisoDi(esito.motivo, esito.dettaglio));
  return componi({ parcheggi: esito.ok ? esito.parcheggi : [], avvisi: [], attribuzione: 'Dati: Google Maps' });
}
