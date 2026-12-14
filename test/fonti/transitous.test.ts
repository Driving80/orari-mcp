import { describe, expect, it } from 'vitest';
import { cercaTransitous } from '../../src/fonti/transitous';
import type { Fetch, Itinerario, Richiesta, TrattoMezzo } from '../../src/tipi';
import piano from '../fixture/transitous-budapest.json';
import luoghi from '../fixture/transitous-geocode.json';

const UA = 'orari-mcp/0.1.0 (+https://drivingtech.it)';
const richiesta: Richiesta = {
  origine: { lat: 47.5039, lon: 19.0551 },
  destinazione: 'Széchenyi fürdő, Budapest',
  partenza: '2026-12-15T14:30:00+01:00',
  preferenza: 'veloce',
  fonte: 'auto',
};

function finta(plan: unknown = piano, geo: unknown = luoghi, status = 200) {
  const chiamate: { url: URL; init?: RequestInit }[] = [];
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    chiamate.push({ url, init });
    return new Response(JSON.stringify(url.pathname.endsWith('/geocode') ? geo : plan), { status });
  }) as Fetch;
  return { chiamate, fetchFn };
}

async function itinerari(plan: unknown, r = richiesta): Promise<Itinerario[]> {
  const esito = await cercaTransitous(r, UA, finta(plan).fetchFn);
  if (!esito.ok) throw new Error(esito.motivo);
  return esito.itinerari;
}

const copia = () => structuredClone(piano) as any;

describe('cercaTransitous', () => {
  it('User-Agent: ogni chiamata lo porta, con un tempo massimo', async () => {
    const { chiamate, fetchFn } = finta();
    await cercaTransitous(richiesta, UA, fetchFn);
    expect(chiamate).toHaveLength(2);
    for (const c of chiamate) {
      expect(new Headers(c.init?.headers).get('User-Agent')).toBe(UA);
      expect(c.init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('geocoding: plan usa le coordinate del primo risultato', async () => {
    const { chiamate, fetchFn } = finta();
    const esito = await cercaTransitous(richiesta, UA, fetchFn);
    const [geo, plan] = chiamate.map((c) => c.url);
    expect(geo.pathname).toBe('/api/v1/geocode');
    expect(geo.searchParams.get('text')).toBe('Széchenyi fürdő, Budapest');
    expect(plan.pathname).toBe('/api/v6/plan');
    expect(Object.fromEntries(plan.searchParams)).toMatchObject({
      fromPlace: '47.5039,19.0551',
      toPlace: '47.5186,19.081',
      time: '2026-12-15T14:30:00+01:00',
      arriveBy: 'false',
      numItineraries: '3',
      maxItineraries: '3',
    });
    expect(esito).toMatchObject({
      destinazione: { nome: 'Széchenyi fürdő', coordinate: { lat: 47.5186, lon: 19.081 } },
    });
  });

  it('arrivo_entro diventa arriveBy', async () => {
    const { chiamate, fetchFn } = finta();
    const arrivo = '2026-12-15T15:00:00+01:00';
    await cercaTransitous({ ...richiesta, partenza: undefined, arrivo_entro: arrivo }, UA, fetchFn);
    expect(chiamate[1].url.searchParams.get('arriveBy')).toBe('true');
    expect(chiamate[1].url.searchParams.get('time')).toBe(arrivo);
  });

  it('geocoding vuoto: destinazione o origine non trovata', async () => {
    expect(await cercaTransitous(richiesta, UA, finta(piano, []).fetchFn)).toEqual({
      ok: false, fonte: 'transitous', motivo: 'vuoto', dettaglio: 'destinazione non trovata',
    });
    const r = { ...richiesta, origine: 'x', destinazione: { lat: 1, lon: 2 } };
    expect(await cercaTransitous(r, UA, finta(piano, []).fetchFn)).toMatchObject({
      motivo: 'vuoto', dettaglio: 'origine non trovata',
    });
  });

  it('tempo reale: orari in tempo reale e mappatura completa', async () => {
    const esito = await cercaTransitous(richiesta, UA, finta().fetchFn);
    expect(esito).toMatchObject({ ok: true, fonte: 'transitous', fuso: 'Europe/Budapest', tempo_reale: 'sì' });
    if (!esito.ok) return;
    expect(esito.itinerari[0]).toEqual({
      partenza: '14:34', arrivo: '14:46',
      partenza_iso: '2026-12-15T13:34:00Z', arrivo_iso: '2026-12-15T13:46:00Z',
      durata_min: 12, cambi: 0, piedi_m: 200,
      tratti: [
        { tipo: 'piedi', metri: 120, minuti: 2 },
        {
          tipo: 'mezzo', veicolo: 'metro', linea: 'M1', direzione: 'Mexikói út',
          sale_a: 'Bajcsy-Zsilinszky út', ora_partenza: '14:34', partenza_iso: '2026-12-15T13:34:00Z',
          scende_a: 'Széchenyi fürdő', ora_arrivo: '14:44', arrivo_iso: '2026-12-15T13:44:00Z',
          fermate: 5, tempo_reale: true,
        },
        { tipo: 'piedi', metri: 80, minuti: 2 },
      ],
    });
  });

  it('senza tempo reale usa gli orari programmati', async () => {
    const plan = copia();
    plan.itineraries[0].legs[1].realTime = false;
    const [it0] = await itinerari(plan);
    expect(it0.tratti[1]).toMatchObject({ ora_partenza: '14:32', ora_arrivo: '14:42', tempo_reale: false });
    expect(await cercaTransitous(richiesta, UA, finta(plan).fetchFn)).toMatchObject({ tempo_reale: 'no' });
  });

  it('veicoli, cambi e durata oltre la mezzanotte', async () => {
    const modi = {
      METRO: 'metro', TRAM: 'tram', COACH: 'bus', SUBURBAN: 'treno suburbano', NIGHT_RAIL: 'treno',
      FERRY: 'traghetto', FUNICULAR: 'funicolare', AERIAL_LIFT: 'funivia', OTHER: 'mezzo',
    };
    const plan = copia();
    const metro = plan.itineraries[0].legs[1];
    plan.itineraries[0].legs = Object.keys(modi).map((mode) => ({
      ...metro, mode, startTime: '2026-12-15T22:50:00Z', endTime: '2026-12-15T23:10:00Z',
    }));
    const [it0] = await itinerari(plan);
    expect(it0.tratti.map((t) => (t as TrattoMezzo).veicolo)).toEqual(Object.values(modi));
    expect(it0).toMatchObject({ partenza: '23:50', arrivo: '00:10', durata_min: 20, cambi: 8 });
  });

  it('nessun itinerario: vuoto; solo a piedi: solo_piedi', async () => {
    const vuoto = { ...piano, itineraries: [] };
    expect(await cercaTransitous(richiesta, UA, finta(vuoto).fetchFn)).toMatchObject({ motivo: 'vuoto' });
    const piedi = copia();
    piedi.itineraries[0].legs.splice(1, 1);
    expect(await cercaTransitous(richiesta, UA, finta(piedi).fetchFn)).toMatchObject({ motivo: 'solo_piedi' });
    const diretto = { ...vuoto, direct: piedi.itineraries };
    expect(await cercaTransitous(richiesta, UA, finta(diretto).fetchFn)).toMatchObject({ motivo: 'solo_piedi' });
  });

  it.each([
    [429, 'quota'], [500, 'server'], [503, 'server'], [400, 'configurazione'], [404, 'configurazione'],
  ])('esiti: %i → %s', async (status, motivo) => {
    const esito = await cercaTransitous(richiesta, UA, finta({}, luoghi, status).fetchFn);
    expect(esito).toMatchObject({ ok: false, fonte: 'transitous', motivo });
  });

  it.each(['TimeoutError', 'AbortError'])('esiti: %s → tempo', async (nome) => {
    const fetchFn = (async () => {
      throw new DOMException('scaduto', nome);
    }) as Fetch;
    expect(await cercaTransitous(richiesta, UA, fetchFn)).toMatchObject({ motivo: 'tempo' });
  });
});
