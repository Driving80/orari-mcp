import { describe, expect, it } from 'vitest';
import { luogoDestinazione } from '../../src/fonti/transitous-luogo';
import type { Fetch } from '../../src/tipi';

const UA = 'orari-mcp/0.1.0 (+https://drivingtech.it)';
const base = { name: 'Via Inventata 3', lat: 45.1, lon: 9.2, areas: [{ name: 'Borgofinto', adminLevel: 8 }] };

function finta(corpo: unknown, status = 200) {
  const chiamate: { url: URL; init?: RequestInit }[] = [];
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    chiamate.push({ url: new URL(String(input)), init });
    return new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status });
  }) as Fetch;
  return { chiamate, fetchFn };
}

const cerca = (corpo: unknown, status?: number) =>
  luogoDestinazione('x', undefined, UA, finta(corpo, status).fetchFn);

describe('luogoDestinazione', () => {
  it('indirizzo: punto preciso e paese', async () => {
    expect(await cerca([{ ...base, type: 'ADDRESS', country: 'it' }]))
      .toEqual({ punto: { lat: 45.1, lon: 9.2 }, preciso: true, paese: 'IT' });
  });

  it('fermata: preciso, senza paese se la risposta non lo dà', async () => {
    expect(await cerca([{ ...base, type: 'STOP' }])).toEqual({ punto: { lat: 45.1, lon: 9.2 }, preciso: true });
  });

  it('luogo con categoria: preciso', async () => {
    expect((await cerca([{ ...base, type: 'PLACE', name: 'Museo Finto', category: 'museum_16' }]))?.preciso).toBe(true);
  });

  it.each([
    ['città', { name: 'Borgofinto', category: 'none' }],
    ['quartiere senza categoria', { name: 'Rione Finto' }],
    ['omonimo di un\'area', { name: 'borgofinto', category: 'townhall_16' }],
  ])('%s: non preciso', async (_, dati) => {
    expect((await cerca([{ ...base, type: 'PLACE', ...dati }]))?.preciso).toBe(false);
  });

  it.each([
    ['vuota', [], 200],
    ['HTTP 500', [{ ...base, type: 'ADDRESS' }], 500],
    ['non JSON', '<html>', 200],
    ['non lista', {}, 200],
    ['senza coordinate', [{ type: 'ADDRESS', name: 'x' }], 200],
  ])('risposta %s: null', async (_, corpo, status) => {
    expect(await cerca(corpo, status)).toBeNull();
  });

  it('errore di rete: null', async () => {
    const rotta = (async () => { throw new Error('rete'); }) as Fetch;
    expect(await luogoDestinazione('x', undefined, UA, rotta)).toBeNull();
  });

  it('chiede testo e lingua con User-Agent e tempo massimo; vicinoA diventa place=lat,lon', async () => {
    const senza = finta([]);
    await luogoDestinazione('Via Inventata 3', undefined, UA, senza.fetchFn);
    const { url, init } = senza.chiamate[0];
    expect(url.origin + url.pathname).toBe('https://api.transitous.org/api/v1/geocode');
    expect(url.searchParams.get('text')).toBe('Via Inventata 3');
    expect(url.searchParams.get('language')).toBe('it');
    expect(url.searchParams.has('place')).toBe(false);
    expect(new Headers(init?.headers).get('User-Agent')).toBe(UA);
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const con = finta([]);
    await luogoDestinazione('x', { lat: 45.5, lon: 9.25 }, UA, con.fetchFn);
    expect(con.chiamate[0].url.searchParams.get('place')).toBe('45.5,9.25');
  });
});
