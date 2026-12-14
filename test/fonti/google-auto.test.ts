import { describe, expect, it } from 'vitest';
import type { RichiestaAuto } from '../../src/auto/tipi';
import { cercaAuto } from '../../src/fonti/google-auto';
import type { Fetch } from '../../src/tipi';
import percorsi from '../fixture/google-auto-percorsi.json';

const CHIAVE = 'chiave-finta-123';
const base: RichiestaAuto = {
  origine: 'Via di Prova 1', destinazione: { lat: 45.1, lon: 9.2 }, evita: [], confronta_partenze: false,
};

function finta(corpo: unknown, status = 200) {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as Fetch;
  return { fetchFn, chiamate };
}

async function inviato(r: Partial<RichiestaAuto>, pedaggi: boolean) {
  const { fetchFn, chiamate } = finta(percorsi);
  await cercaAuto({ ...base, ...r }, CHIAVE, { pedaggi }, fetchFn);
  const { url, init } = chiamate[0]!;
  const headers = new Headers(init.headers);
  return {
    url, init, headers, campi: headers.get('X-Goog-FieldMask')!, corpo: JSON.parse(init.body as string),
  };
}

async function riuscito(corpo: unknown, pedaggi = true) {
  const esito = await cercaAuto(base, CHIAVE, { pedaggi }, finta(corpo).fetchFn);
  if (!esito.ok) throw new Error(esito.motivo);
  return esito;
}

describe('corpo della richiesta', () => {
  it('con evita e pedaggi', async () => {
    const { url, init, headers, campi, corpo } = await inviato(
      { evita: ['autostrade'], partenza: '2030-01-01T10:00:00+01:00' }, true);
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(headers.get('X-Goog-Api-Key')).toBe(CHIAVE);
    expect(corpo).toEqual({
      origin: { address: 'Via di Prova 1' },
      destination: { location: { latLng: { latitude: 45.1, longitude: 9.2 } } },
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', computeAlternativeRoutes: true,
      languageCode: 'it', units: 'METRIC', departureTime: '2030-01-01T10:00:00+01:00',
      routeModifiers: { avoidHighways: true }, extraComputations: ['TOLLS'],
    });
    expect(campi.endsWith(',routes.travelAdvisory.tollInfo')).toBe(true);
  });

  it('traduce le altre voci di evita', async () => {
    const { corpo } = await inviato({ evita: ['pedaggi', 'traghetti'] }, false);
    expect(corpo.routeModifiers).toEqual({ avoidTolls: true, avoidFerries: true });
  });

  it('senza pedaggi', async () => {
    const { campi, corpo } = await inviato({}, false);
    expect(corpo).not.toHaveProperty('extraComputations');
    expect(corpo).not.toHaveProperty('routeModifiers');
    expect(corpo).not.toHaveProperty('departureTime');
    expect(campi).toBe('routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,'
      + 'routes.routeLabels,routes.warnings,routes.legs.endLocation');
    expect((await riuscito(percorsi, false)).percorsi[0]!.pedaggio).toBeNull();
  });
});

describe('mappatura', () => {
  it('minuti, ritardo, distanza, pedaggio e arrivo; al massimo 3 percorsi in ordine', async () => {
    const { percorsi: trovati, arrivo } = await riuscito(percorsi);
    expect(trovati).toHaveLength(3);
    expect(trovati[0]).toEqual({
      durata_min: 38, durata_statica_min: 29, ritardo_min: 9, distanza_km: 23.5, descrizione: 'Via Inventata',
      etichette: ['DEFAULT_ROUTE'], avvisi_google: ['Avviso di prova'],
      pedaggio: { presente: true, prezzo: { importo: 3.5, valuta: 'EUR' } },
    });
    expect(trovati[1]).toMatchObject({
      descrizione: '', etichette: [], avvisi_google: [], pedaggio: { presente: false },
    });
    expect(trovati[2]!.pedaggio).toStrictEqual({ presente: true });
    expect(arrivo).toEqual({ lat: 45.1, lon: 9.2 });
  });

  it('statica maggiore: ritardo zero', async () => {
    const corpo = { routes: [{ duration: '600s', staticDuration: '900s' }] };
    expect((await riuscito(corpo)).percorsi[0]!.ritardo_min).toBe(0);
  });
});

describe('errori', () => {
  it.each([
    [429, {}, 'quota'], [403, {}, 'configurazione'], [503, {}, 'server'], [200, { routes: [] }, 'vuoto'],
  ])('HTTP %i', async (status, corpo, motivo) => {
    const esito = await cercaAuto(base, CHIAVE, { pedaggi: false }, finta(corpo, status).fetchFn);
    expect(esito).toMatchObject({ ok: false, motivo });
  });

  it.each([['TimeoutError', 'tempo'], ['TypeError', 'server']])('%s senza il messaggio', async (nome, motivo) => {
    const fetchFn = (async () => {
      throw Object.assign(new Error(CHIAVE), { name: nome });
    }) as unknown as Fetch;
    const esito = await cercaAuto(base, CHIAVE, { pedaggi: false }, fetchFn);
    expect(esito).toMatchObject({ ok: false, motivo });
    expect(JSON.stringify(esito)).not.toContain(CHIAVE);
  });
});
