import type { EsitoGiro, Evita, Leg, MotivoFallimento, OpzioniGiro } from '../auto/tipi';
import type { Coordinate, Fetch, Luogo } from '../tipi';

const URL_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const CAMPI = [
  'routes.description', 'routes.routeLabels', 'routes.warnings', 'routes.legs.duration',
  'routes.legs.staticDuration', 'routes.legs.distanceMeters', 'routes.legs.endLocation',
];
const CAMPO_ORDINE = 'routes.optimizedIntermediateWaypointIndex';

const EVITA: Record<Evita, string> = {
  pedaggi: 'avoidTolls', autostrade: 'avoidHighways', traghetti: 'avoidFerries',
};

interface LegGrezzo {
  duration?: string;
  staticDuration?: string;
  distanceMeters?: number;
  endLocation?: { latLng?: { latitude: number; longitude: number } };
}

interface Percorso {
  description?: string;
  routeLabels?: string[];
  warnings?: string[];
  optimizedIntermediateWaypointIndex?: number[];
  legs?: LegGrezzo[];
}

const minuti = (durata?: string) => Math.round((durata ? Number.parseFloat(durata) : 0) / 60);

const punto = (l: Luogo) =>
  typeof l === 'string' ? { address: l } : { location: { latLng: { latitude: l.lat, longitude: l.lon } } };

function mappaLeg(l: LegGrezzo): Leg {
  const fine = l.endLocation?.latLng;
  const arrivo: Coordinate | undefined = fine ? { lat: fine.latitude, lon: fine.longitude } : undefined;
  return {
    durata_min: minuti(l.duration),
    durata_statica_min: minuti(l.staticDuration),
    distanza_km: Math.round((l.distanceMeters ?? 0) / 100) / 10,
    ...(arrivo ? { arrivo } : {}),
  };
}

const errore = (motivo: MotivoFallimento, dettaglio: string): EsitoGiro => ({ ok: false, motivo, dettaglio });

export async function cercaGiro(
  origine: Luogo, intermedi: Luogo[], destinazione: Luogo, o: OpzioniGiro, chiave: string, fetchFn: Fetch = fetch,
): Promise<EsitoGiro> {
  const ottimizza = o.ottimizza && intermedi.length > 1;
  const campi = ottimizza ? [...CAMPI, CAMPO_ORDINE] : CAMPI;
  let corpo: { routes?: Percorso[] };
  try {
    const risposta = await fetchFn(URL_ROUTES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': campi.join(',') },
      body: JSON.stringify({
        origin: punto(origine),
        destination: punto(destinazione),
        intermediates: intermedi.map(punto),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: false,
        languageCode: 'it',
        units: 'METRIC',
        ...(o.partenzaIso ? { departureTime: o.partenzaIso } : {}),
        ...(ottimizza ? { optimizeWaypointOrder: true } : {}),
        ...(o.evita.length ? { routeModifiers: Object.fromEntries(o.evita.map((v) => [EVITA[v], true])) } : {}),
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

  const percorso = corpo?.routes?.[0];
  if (!percorso) return errore('vuoto', 'Google Routes non ha trovato percorsi');

  const legsGrezzi = percorso.legs ?? [];
  if (legsGrezzi.length !== intermedi.length + 1) {
    return errore('server', 'Google Routes: risposta incompleta');
  }

  const ordine = percorso.optimizedIntermediateWaypointIndex ?? intermedi.map((_, i) => i);
  return {
    ok: true,
    ordine,
    legs: legsGrezzi.map(mappaLeg),
    descrizione: percorso.description ?? '',
    etichette: percorso.routeLabels ?? [],
    avvisi_google: percorso.warnings ?? [],
  };
}
