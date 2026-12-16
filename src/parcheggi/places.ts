import type { EsitoParcheggi, MotivoFallimento, Parcheggio, RichiestaParcheggi } from '../auto/tipi';
import { distanzaKm } from '../geo';
import type { Coordinate, Fetch } from '../tipi';

const URL_PLACES = 'https://places.googleapis.com/v1/places:searchText';
const RAGGIO_M = 800;
const TETTO_M = 2000;

// Solo i campi letti.
interface Posto {
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
}
type Errore = Extract<EsitoParcheggi, { ok: false }>;

export const chiamatePlaces = (r: RichiestaParcheggi): number => (typeof r.vicino_a === 'string' ? 2 : 1);

const errore = (motivo: MotivoFallimento, dettaglio: string): Errore => ({ ok: false, motivo, dettaglio });

async function chiama(corpo: object, campi: string, chiave: string, fetchFn: Fetch): Promise<Posto[] | Errore> {
  try {
    const risposta = await fetchFn(URL_PLACES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': campi },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
    const { status } = risposta;
    if (!risposta.ok) {
      const motivo = status === 429 ? 'quota' : status >= 400 && status < 500 ? 'configurazione' : 'server';
      return errore(motivo, `Google Places ha risposto HTTP ${status}`);
    }
    return ((await risposta.json()) as { places?: Posto[] }).places ?? [];
  } catch (e) {
    // Il messaggio dell'errore non si riporta: può contenere la richiesta, chiave compresa.
    const nome = e instanceof Error ? e.name : '';
    return nome === 'TimeoutError' || nome === 'AbortError'
      ? errore('tempo', 'Google Places non ha risposto entro 8 s')
      : errore('server', 'Google Places non raggiungibile o risposta illeggibile');
  }
}

const coordinate = (l: NonNullable<Posto['location']>): Coordinate => ({ lat: l.latitude, lon: l.longitude });

export async function cercaParcheggi(
  r: RichiestaParcheggi, chiave: string, fetchFn: Fetch = fetch,
): Promise<EsitoParcheggi> {
  let centro: Coordinate;
  if (typeof r.vicino_a === 'string') {
    const trovati = await chiama(
      { textQuery: r.vicino_a, pageSize: 1, languageCode: 'it' }, 'places.location', chiave, fetchFn,
    );
    if (!Array.isArray(trovati)) return trovati;
    const luogo = trovati[0]?.location;
    if (!luogo) return errore('vuoto', 'Google Places non ha trovato il luogo');
    centro = coordinate(luogo);
  } else {
    centro = r.vicino_a;
  }

  const posti = await chiama(
    {
      textQuery: 'parcheggio', includedType: 'parking', languageCode: 'it', pageSize: 10,
      locationBias: { circle: { center: { latitude: centro.lat, longitude: centro.lon }, radius: RAGGIO_M } },
    },
    'places.displayName,places.formattedAddress,places.location', chiave, fetchFn,
  );
  if (!Array.isArray(posti)) return posti;

  const parcheggi = posti.flatMap((p): Parcheggio[] => {
    if (!p.location) return [];
    const punto = coordinate(p.location);
    const nome = p.displayName?.text ?? '';
    const indirizzo = p.formattedAddress ?? '';
    const cercato = encodeURIComponent([nome, indirizzo].filter(Boolean).join(', '));
    return [{
      nome, indirizzo, punto,
      distanza_m: Math.round(distanzaKm(centro, punto) * 100) * 10,
      link_maps: `https://www.google.com/maps/search/?api=1&query=${cercato}`,
    }];
  });
  parcheggi.sort((a, b) => a.distanza_m - b.distanza_m);
  const vicini = parcheggi.filter((p) => p.distanza_m <= TETTO_M);
  return { ok: true, centro, parcheggi: vicini.slice(0, r.quanti) };
}
