import type { Evita } from '../auto/tipi';
import type { Fetch, Luogo } from '../tipi';

const URL_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';

const punto = (l: Luogo) =>
  typeof l === 'string' ? { address: l } : { location: { latLng: { latitude: l.lat, longitude: l.lon } } };

/** Minuti in auto partendo a `partenzaIso`; null se Google non risponde o non trova percorsi. */
export async function durataAuto(
  origine: Luogo, destinazione: Luogo, partenzaIso: string, evita: Evita[], chiave: string, fetchFn: Fetch = fetch,
): Promise<number | null> {
  try {
    const risposta = await fetchFn(URL_ROUTES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': 'routes.duration' },
      body: JSON.stringify({
        origin: punto(origine),
        destination: punto(destinazione),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: false,
        departureTime: partenzaIso,
        languageCode: 'it',
        units: 'METRIC',
        ...(evita.length ? {
          routeModifiers: {
            avoidTolls: evita.includes('pedaggi'),
            avoidHighways: evita.includes('autostrade'),
            avoidFerries: evita.includes('traghetti'),
          },
        } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!risposta.ok) return null;
    const corpo = (await risposta.json()) as { routes?: { duration?: string }[] };
    const durata = corpo.routes?.[0]?.duration;
    return durata ? Math.round(Number.parseFloat(durata) / 60) : null;
  } catch {
    // L'errore non si riporta: può contenere la richiesta, chiave compresa.
    return null;
  }
}
