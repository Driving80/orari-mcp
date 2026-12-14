import type { EsitoAuto, Evita, MotivoFallimento, Pedaggio, PercorsoAuto, RichiestaAuto } from '../auto/tipi';
import type { Fetch, Luogo } from '../tipi';

const URL_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const CAMPI = [
  'routes.duration', 'routes.staticDuration', 'routes.distanceMeters', 'routes.description',
  'routes.routeLabels', 'routes.warnings', 'routes.legs.endLocation',
];
const CAMPO_PEDAGGI = 'routes.travelAdvisory.tollInfo';

const EVITA: Record<Evita, string> = {
  pedaggi: 'avoidTolls', autostrade: 'avoidHighways', traghetti: 'avoidFerries',
};

// Solo i campi letti. La Routes API omette quelli a zero.
interface Percorso {
  duration?: string;
  staticDuration?: string;
  distanceMeters?: number;
  description?: string;
  routeLabels?: string[];
  warnings?: string[];
  travelAdvisory?: { tollInfo?: { estimatedPrice?: { currencyCode: string; units?: string; nanos?: number }[] } };
  legs?: { endLocation?: { latLng?: { latitude: number; longitude: number } } }[];
}

const minuti = (durata?: string) => Math.round((durata ? Number.parseFloat(durata) : 0) / 60);

const punto = (l: Luogo) =>
  typeof l === 'string' ? { address: l } : { location: { latLng: { latitude: l.lat, longitude: l.lon } } };

function mappaPedaggio(p: Percorso): Pedaggio {
  const info = p.travelAdvisory?.tollInfo;
  if (!info) return { presente: false };
  const prezzo = info.estimatedPrice?.[0];
  if (!prezzo) return { presente: true };
  return {
    presente: true,
    prezzo: { importo: Number(prezzo.units ?? 0) + (prezzo.nanos ?? 0) / 1e9, valuta: prezzo.currencyCode },
  };
}

function mappaPercorso(p: Percorso, pedaggi: boolean): PercorsoAuto {
  const durata = minuti(p.duration);
  const statica = minuti(p.staticDuration);
  return {
    durata_min: durata,
    durata_statica_min: statica,
    ritardo_min: Math.max(0, durata - statica),
    distanza_km: Math.round((p.distanceMeters ?? 0) / 100) / 10,
    descrizione: p.description ?? '',
    etichette: p.routeLabels ?? [],
    avvisi_google: p.warnings ?? [],
    pedaggio: pedaggi ? mappaPedaggio(p) : null,
  };
}

const errore = (motivo: MotivoFallimento, dettaglio: string): EsitoAuto => ({ ok: false, motivo, dettaglio });

export async function cercaAuto(
  r: RichiestaAuto, chiave: string, opzioni: { pedaggi: boolean }, fetchFn: Fetch = fetch,
): Promise<EsitoAuto> {
  const campi = opzioni.pedaggi ? [...CAMPI, CAMPO_PEDAGGI] : CAMPI;
  let corpo: { routes?: Percorso[] };
  try {
    const risposta = await fetchFn(URL_ROUTES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': campi.join(',') },
      body: JSON.stringify({
        origin: punto(r.origine),
        destination: punto(r.destinazione),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: true,
        languageCode: 'it',
        units: 'METRIC',
        ...(r.partenza ? { departureTime: r.partenza } : {}),
        ...(r.evita.length ? { routeModifiers: Object.fromEntries(r.evita.map((v) => [EVITA[v], true])) } : {}),
        ...(opzioni.pedaggi ? { extraComputations: ['TOLLS'] } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const { status } = risposta;
    if (!risposta.ok) {
      const motivo = status === 429 ? 'quota' : status >= 400 && status < 500 ? 'configurazione' : 'server';
      return errore(motivo, `Google Routes ha risposto HTTP ${status}`);
    }
    corpo = (await risposta.json()) as typeof corpo;
  } catch (e) {
    // Il messaggio dell'errore non si riporta: può contenere la richiesta, chiave compresa.
    const nome = e instanceof Error ? e.name : '';
    return nome === 'TimeoutError' || nome === 'AbortError'
      ? errore('tempo', 'Google Routes non ha risposto entro 8 s')
      : errore('server', 'Google Routes non raggiungibile o risposta illeggibile');
  }

  const percorsi = (corpo?.routes ?? []).slice(0, 3);
  if (!percorsi.length) return errore('vuoto', 'Google Routes non ha trovato percorsi');

  const fine = percorsi[0]!.legs?.at(-1)?.endLocation?.latLng;
  return {
    ok: true,
    percorsi: percorsi.map((p) => mappaPercorso(p, opzioni.pedaggi)),
    ...(fine ? { arrivo: { lat: fine.latitude, lon: fine.longitude } } : {}),
  };
}
