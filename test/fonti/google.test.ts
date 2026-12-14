import { describe, expect, it } from 'vitest';
import { cercaGoogle } from '../../src/fonti/google';
import type { Fetch, Richiesta } from '../../src/tipi';
import budapest from '../fixture/google-budapest.json';
import vuoto from '../fixture/google-vuoto.json';

const CHIAVE = 'chiave-finta-123';
const base: Richiesta = {
  origine: 'Bajcsy-Zsilinszky út, Budapest',
  destinazione: 'Széchenyi fürdő',
  preferenza: 'veloce',
  fonte: 'auto',
};

function finta(corpo: unknown, status = 200) {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as Fetch;
  return { fetchFn, chiamate };
}

async function inviato(r: Partial<Richiesta>) {
  const { fetchFn, chiamate } = finta(budapest);
  await cercaGoogle({ ...base, ...r }, CHIAVE, fetchFn);
  const { url, init } = chiamate[0]!;
  return { url, init, headers: new Headers(init.headers), corpo: JSON.parse(init.body as string) };
}

async function itinerari(corpo: unknown, r: Partial<Richiesta> = {}) {
  const esito = await cercaGoogle({ ...base, ...r }, CHIAVE, finta(corpo).fetchFn);
  if (!esito.ok) throw new Error(esito.motivo);
  return esito;
}

const passo = (transitDetails: object) => ({ travelMode: 'TRANSIT', transitDetails });
const piedi = (distanceMeters: number, secondi: number) => ({
  travelMode: 'WALK', distanceMeters, staticDuration: secondi + 's',
});

describe('corpo della richiesta', () => {
  it('manda metodo, header, parametri fissi e scadenza', async () => {
    const { url, init, headers, corpo } = await inviato({});
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Goog-Api-Key')).toBe(CHIAVE);
    for (const campo of ['routes.duration', 'routes.legs.endLocation', 'routes.legs.steps.travelMode',
      'routes.legs.steps.distanceMeters', 'routes.legs.steps.staticDuration', 'routes.legs.steps.transitDetails']) {
      expect(headers.get('X-Goog-FieldMask')!.split(',')).toContain(campo);
    }
    expect(corpo).toMatchObject({
      travelMode: 'TRANSIT', computeAlternativeRoutes: true, languageCode: 'it', units: 'METRIC',
    });
  });

  it('traduce la preferenza', async () => {
    expect((await inviato({ preferenza: 'meno_cambi' })).corpo.transitPreferences)
      .toEqual({ routingPreference: 'FEWER_TRANSFERS' });
    expect((await inviato({ preferenza: 'meno_piedi' })).corpo.transitPreferences)
      .toEqual({ routingPreference: 'LESS_WALKING' });
    expect((await inviato({})).corpo).not.toHaveProperty('transitPreferences');
  });

  it('usa address per il testo e location.latLng per le coordinate', async () => {
    const { corpo } = await inviato({ destinazione: { lat: 47.5186, lon: 19.081 } });
    expect(corpo.origin).toEqual({ address: base.origine });
    expect(corpo.destination).toEqual({ location: { latLng: { latitude: 47.5186, longitude: 19.081 } } });
  });

  it('manda la partenza oppure l\'arrivo, mai entrambi', async () => {
    const t = '2026-12-15T14:00:00+01:00';
    const conPartenza = (await inviato({ partenza: t })).corpo;
    expect(conPartenza.departureTime).toBe(t);
    expect(conPartenza).not.toHaveProperty('arrivalTime');
    const conArrivo = (await inviato({ arrivo_entro: t })).corpo;
    expect(conArrivo.arrivalTime).toBe(t);
    expect(conArrivo).not.toHaveProperty('departureTime');
  });
});

describe('mappa Budapest', () => {
  it('normalizza gli itinerari nell\'ordine della risposta', async () => {
    const esito = await itinerari(budapest);
    expect(esito).toMatchObject({
      fonte: 'google', fuso: 'Europe/Budapest', tempo_reale: 'ignoto',
      destinazione: { nome: 'Széchenyi fürdő', coordinate: { lat: 47.5186, lon: 19.081 } },
    });
    expect(esito.itinerari).toHaveLength(3);
    expect(esito.itinerari.map((i) => i.partenza)).toEqual(['14:32', '14:35', '14:37']);
    expect(esito.itinerari[0]).toEqual({
      partenza: '14:32', partenza_iso: '2026-12-15T13:32:00Z',
      arrivo: '14:46', arrivo_iso: '2026-12-15T13:46:00Z',
      durata_min: 14, cambi: 0, piedi_m: 200,
      tratti: [
        { tipo: 'piedi', metri: 120, minuti: 2 },
        {
          tipo: 'mezzo', veicolo: 'metro', linea: 'M1', direzione: 'Mexikói út',
          sale_a: 'Bajcsy-Zsilinszky út', ora_partenza: '14:32', partenza_iso: '2026-12-15T13:32:00Z',
          scende_a: 'Széchenyi fürdő', ora_arrivo: '14:44', arrivo_iso: '2026-12-15T13:44:00Z',
          fermate: 5, frequenza_min: 5, tempo_reale: false,
        },
        { tipo: 'piedi', metri: 80, minuti: 2 },
      ],
    });
    expect(esito.itinerari[1]!.tratti[1]).toMatchObject({ veicolo: 'bus', linea: '72' });
    expect(esito.itinerari[1]!.tratti[1]).not.toHaveProperty('frequenza_min');
  });

  it('usa le coordinate richieste come nome della destinazione', async () => {
    const esito = await itinerari(budapest, { destinazione: { lat: 47.5, lon: 19 } });
    expect(esito.destinazione.nome).toBe('47.5,19');
  });

  it('somma i piedi, conta i cambi e passa la mezzanotte', async () => {
    const mezzo = (type: string, da: string, a: string) => passo({
      stopDetails: { departureTime: da, arrivalTime: a },
      localizedValues: { departureTime: { time: { text: da.slice(11, 16) }, timeZone: 'UTC' } },
      transitLine: { name: 'Linea lunga', vehicle: { type } },
    });
    const esito = await itinerari({ routes: [{ legs: [{ steps: [
      mezzo('TROLLEYBUS', '2026-12-15T23:50:00Z', '2026-12-15T23:55:00Z'),
      mezzo('IGNOTO', '2026-12-15T23:57:00Z', '2026-12-16T00:05:00Z'),
      piedi(10, 20), piedi(15, 20), piedi(5, 20),
    ] }] }] });
    const it0 = esito.itinerari[0]!;
    expect(it0).toMatchObject({
      arrivo: '00:06', arrivo_iso: '2026-12-16T00:06:00Z', durata_min: 16, cambi: 1, piedi_m: 30,
    });
    expect(it0.tratti[0]).toMatchObject({ veicolo: 'filobus', linea: 'Linea lunga' });
    expect(it0.tratti[1]).toMatchObject({ veicolo: 'mezzo' });
    expect(it0.tratti.slice(2)).toEqual([{ tipo: 'piedi', metri: 30, minuti: 1 }]);
  });
});

describe('esiti', () => {
  const soloPiedi = { routes: [{ legs: [{ steps: [piedi(500, 400)] }] }] };
  it.each([
    ['corpo vuoto', vuoto, 200, 'vuoto'],
    ['routes vuoto', { routes: [] }, 200, 'vuoto'],
    ['soli tratti a piedi', soloPiedi, 200, 'solo_piedi'],
    ['429', {}, 429, 'quota'],
    ['503', {}, 503, 'server'],
    ['403', {}, 403, 'configurazione'],
  ])('%s', async (_nome, corpo, status, motivo) => {
    const esito = await cercaGoogle(base, CHIAVE, finta(corpo, status).fetchFn);
    expect(esito).toMatchObject({ ok: false, fonte: 'google', motivo });
  });

  it.each([['TimeoutError', 'tempo'], ['AbortError', 'tempo'], ['TypeError', 'server']])(
    'fetch che rigetta con %s', async (name, motivo) => {
      const fetchFn = (async () => {
        throw Object.assign(new Error(CHIAVE), { name });
      }) as unknown as Fetch;
      const esito = await cercaGoogle(base, CHIAVE, fetchFn);
      expect(esito).toMatchObject({ ok: false, motivo });
      expect(JSON.stringify(esito)).not.toContain(CHIAVE);
    });

  it('risposta 200 non JSON', async () => {
    const fetchFn = (async () => new Response('<html>')) as unknown as Fetch;
    expect(await cercaGoogle(base, CHIAVE, fetchFn)).toMatchObject({ ok: false, motivo: 'server' });
  });
});

describe('nessun segreto nel dettaglio', () => {
  it('con 403 il dettaglio non contiene la chiave', async () => {
    const { fetchFn } = finta({ error: { message: 'API key ' + CHIAVE + ' non valida' } }, 403);
    const esito = await cercaGoogle(base, CHIAVE, fetchFn);
    if (esito.ok) throw new Error('atteso un errore');
    expect(esito.dettaglio).not.toContain(CHIAVE);
    expect(esito.dettaglio).not.toContain('\n');
  });
});
