import { describe, expect, it } from 'vitest';
import type { OpzioniGiro } from '../../src/auto/tipi';
import { cercaGiro } from '../../src/fonti/google-giro';
import type { Fetch, Luogo } from '../../src/tipi';

const CHIAVE = 'chiave-finta-123';
const ORIGINE = 'Via di Prova 1';
const INTERMEDI: Luogo[] = [{ lat: 45.2, lon: 9.3 }, 'Piazza Tappa 2'];
const DESTINAZIONE: Luogo = { lat: 45.1, lon: 9.2 };
const base: OpzioniGiro = { evita: [], ottimizza: false };

function finta(corpo: unknown, status = 200) {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as Fetch;
  return { fetchFn, chiamate };
}

async function inviato(o: Partial<OpzioniGiro>, intermedi = INTERMEDI) {
  const { fetchFn, chiamate } = finta(giro);
  await cercaGiro(ORIGINE, intermedi, DESTINAZIONE, { ...base, ...o }, CHIAVE, fetchFn);
  const { url, init } = chiamate[0]!;
  const headers = new Headers(init.headers);
  return {
    url, init, headers, campi: headers.get('X-Goog-FieldMask')!, corpo: JSON.parse(init.body as string),
  };
}

const giro = {
  routes: [{
    description: 'Via Inventata',
    routeLabels: ['DEFAULT_ROUTE'],
    warnings: ['Avviso di prova'],
    legs: [
      { duration: '600s', staticDuration: '540s', distanceMeters: 12345, endLocation: { latLng: { latitude: 45.2, longitude: 9.3 } } },
      { duration: '300s', staticDuration: '300s', distanceMeters: 5678 },
      { duration: '240s', staticDuration: '240s', distanceMeters: 4000, endLocation: { latLng: { latitude: 45.1, longitude: 9.2 } } },
    ],
  }],
};

async function riuscito(corpo: unknown, o: Partial<OpzioniGiro> = {}, intermedi = INTERMEDI) {
  const esito = await cercaGiro(ORIGINE, intermedi, DESTINAZIONE, { ...base, ...o }, CHIAVE, finta(corpo).fetchFn);
  if (!esito.ok) throw new Error(esito.motivo);
  return esito;
}

describe('corpo della richiesta', () => {
  it('intermedi, niente alternative, senza partenza né ottimizzazione', async () => {
    const { url, init, headers, campi, corpo } = await inviato({});
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(headers.get('X-Goog-Api-Key')).toBe(CHIAVE);
    expect(corpo).toEqual({
      origin: { address: 'Via di Prova 1' },
      destination: { location: { latLng: { latitude: 45.1, longitude: 9.2 } } },
      intermediates: [
        { location: { latLng: { latitude: 45.2, longitude: 9.3 } } },
        { address: 'Piazza Tappa 2' },
      ],
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', computeAlternativeRoutes: false,
      languageCode: 'it', units: 'METRIC',
    });
    expect(corpo).not.toHaveProperty('optimizeWaypointOrder');
    expect(corpo).not.toHaveProperty('departureTime');
    expect(corpo).not.toHaveProperty('routeModifiers');
    expect(campi).toBe('routes.description,routes.routeLabels,routes.warnings,routes.legs.duration,'
      + 'routes.legs.staticDuration,routes.legs.distanceMeters,routes.legs.endLocation');
  });

  it('partenza e evita', async () => {
    const { corpo } = await inviato({ partenzaIso: '2030-01-01T10:00:00+01:00', evita: ['pedaggi', 'traghetti'] });
    expect(corpo.departureTime).toBe('2030-01-01T10:00:00+01:00');
    expect(corpo.routeModifiers).toEqual({ avoidTolls: true, avoidFerries: true });
  });

  it('ottimizza con 2+ intermedi: campo nel corpo e nella FieldMask', async () => {
    const { corpo, campi } = await inviato({ ottimizza: true });
    expect(corpo.optimizeWaypointOrder).toBe(true);
    expect(campi.endsWith(',routes.optimizedIntermediateWaypointIndex')).toBe(true);
  });

  it('ottimizza con un solo intermedio: niente ottimizzazione', async () => {
    const { corpo, campi } = await inviato({ ottimizza: true }, [INTERMEDI[0]!]);
    expect(corpo).not.toHaveProperty('optimizeWaypointOrder');
    expect(campi).not.toContain('optimizedIntermediateWaypointIndex');
  });
});

describe('mappatura', () => {
  it('ordine identità senza indice nella risposta, leg mappati', async () => {
    const esito = await riuscito(giro);
    expect(esito.ordine).toEqual([0, 1]);
    expect(esito.legs).toEqual([
      { durata_min: 10, durata_statica_min: 9, distanza_km: 12.3, arrivo: { lat: 45.2, lon: 9.3 } },
      { durata_min: 5, durata_statica_min: 5, distanza_km: 5.7 },
      { durata_min: 4, durata_statica_min: 4, distanza_km: 4, arrivo: { lat: 45.1, lon: 9.2 } },
    ]);
    expect(esito.descrizione).toBe('Via Inventata');
    expect(esito.etichette).toEqual(['DEFAULT_ROUTE']);
    expect(esito.avvisi_google).toEqual(['Avviso di prova']);
  });

  it('ordine uguale a optimizedIntermediateWaypointIndex del primo percorso', async () => {
    const corpo = { routes: [{ ...giro.routes[0], optimizedIntermediateWaypointIndex: [1, 0] }] };
    expect((await riuscito(corpo, { ottimizza: true })).ordine).toEqual([1, 0]);
  });

  it('descrizione, etichette e avvisi assenti', async () => {
    const esito = await riuscito({ routes: [{ legs: giro.routes[0]!.legs }] });
    expect(esito.descrizione).toBe('');
    expect(esito.etichette).toEqual([]);
    expect(esito.avvisi_google).toEqual([]);
  });

  it('numero di leg sbagliato: server', async () => {
    const corpo = { routes: [{ legs: [giro.routes[0]!.legs[0], giro.routes[0]!.legs[1]] }] };
    const esito = await cercaGiro(ORIGINE, INTERMEDI, DESTINAZIONE, base, CHIAVE, finta(corpo).fetchFn);
    expect(esito).toEqual({ ok: false, motivo: 'server', dettaglio: 'Google Routes: risposta incompleta' });
  });
});

describe('errori', () => {
  it.each([
    [429, {}, 'quota'], [400, {}, 'configurazione'], [503, {}, 'server'], [200, { routes: [] }, 'vuoto'],
  ])('HTTP %i', async (status, corpo, motivo) => {
    const esito = await cercaGiro(ORIGINE, INTERMEDI, DESTINAZIONE, base, CHIAVE, finta(corpo, status).fetchFn);
    expect(esito).toMatchObject({ ok: false, motivo });
  });

  it.each([['TimeoutError', 'tempo'], ['TypeError', 'server']])('%s senza il messaggio', async (nome, motivo) => {
    const fetchFn = (async () => {
      throw Object.assign(new Error(CHIAVE), { name: nome });
    }) as unknown as Fetch;
    const esito = await cercaGiro(ORIGINE, INTERMEDI, DESTINAZIONE, base, CHIAVE, fetchFn);
    expect(esito).toMatchObject({ ok: false, motivo });
    expect(JSON.stringify(esito)).not.toContain(CHIAVE);
  });
});
