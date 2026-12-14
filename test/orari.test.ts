import { describe, it, expect, vi, afterEach } from 'vitest';
import { version } from '../package.json';
import { cercaItinerari } from '../src/orari';
import type { Richiesta } from '../src/tipi';
import google from './fixture/google-budapest.json';
import transitous from './fixture/transitous-budapest.json';
import geocode from './fixture/transitous-geocode.json';

const richiesta: Richiesta = {
  origine: { lat: 47.5045, lon: 19.054 }, destinazione: 'Széchenyi fürdő, Budapest',
  preferenza: 'veloce', fonte: 'auto',
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
type Finta = () => Response | Promise<Response>;

/** fetch finta che instrada per URL. */
function rete(g: Finta = () => json(google), t?: Finta) {
  const chiamate: { url: string; init?: RequestInit }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    chiamate.push({ url: String(url), init });
    if (String(url).includes('routes.googleapis.com')) return g();
    if (t) return t();
    return json(String(url).includes('geocode') ? geocode : transitous);
  }) as typeof fetch;
  const versoTransitous = () => chiamate.filter((c) => c.url.includes('transitous'));
  return { fetchFn, chiamate, versoTransitous };
}
const cerca = (f: typeof fetch, r: Partial<Richiesta> = {}) =>
  cercaItinerari({ ...richiesta, ...r }, { GOOGLE_MAPS_KEY: 'chiave' }, f);

const soloPiedi = { routes: [{ legs: [{ steps: [{ travelMode: 'WALK', distanceMeters: 100, staticDuration: '60s' }] }] }] };
const maiRisponde: Finta = () => new Promise<Response>(() => {});

const log = vi.spyOn(console, 'log').mockImplementation(() => {});
const righe = () => log.mock.calls.map(([riga]) => JSON.parse(riga as string));
afterEach(() => { log.mockClear(); vi.useRealTimers(); });

describe('cercaItinerari', () => {
  it('Google ok: nessuna chiamata a Transitous, nessun avviso', async () => {
    const { fetchFn, versoTransitous } = rete();
    const risposta = await cerca(fetchFn);
    expect(risposta.fonte).toBe('google');
    expect(versoTransitous()).toHaveLength(0);
    expect(risposta.avvisi).toEqual([]);
    expect(risposta.itinerari).toHaveLength(2);
    expect(risposta.destinazione?.distanza_km).toBe(3);
    expect(risposta.attribuzione).toBe('Dati: Google Maps');
    expect(risposta.link_maps).toContain('origin=47.5045,19.054');
    expect(risposta.testo).toContain(risposta.link_maps);
  });

  it.each<[string, Finta]>([
    ['vuoto', () => json({})],
    ['solo tratti a piedi', () => json(soloPiedi)],
    ['429', () => json({}, 429)],
    ['503', () => json({}, 503)],
    ['risposta malformata', () => json({ routes: [{ legs: [{ steps: [{ travelMode: 'TRANSIT', transitDetails: {} }] }] }] })],
  ])('riserva: %s', async (_, g) => {
    const risposta = await cerca(rete(g).fetchFn);
    expect(risposta.fonte).toBe('transitous');
    expect(risposta.avvisi).toEqual([]);
    expect(risposta.itinerari.length).toBeGreaterThan(0);
  });

  it('riserva: oltre il tempo (10 s in tutto)', async () => {
    vi.useFakeTimers();
    const attesa = cerca(rete(maiRisponde).fetchFn);
    await vi.advanceTimersByTimeAsync(10_000);
    const risposta = await attesa;
    expect(risposta.fonte).toBe('transitous');
    expect(risposta.avvisi).toEqual([]);
    expect(righe()[0]).toMatchObject({ fonte: 'google', esito: 'tempo' });
  });

  it('il tempo vale anche per Transitous con più chiamate', async () => {
    vi.useFakeTimers();
    const lenta: Finta = () => new Promise((fatto) => setTimeout(() => fatto(json(geocode)), 6_000));
    const attesa = cerca(rete(undefined, lenta).fetchFn, { fonte: 'transitous' });
    await vi.advanceTimersByTimeAsync(10_000);
    await attesa;
    expect(righe()).toEqual([{ fonte: 'transitous', esito: 'tempo', ms: 10_000 }]);
  });

  it('configurazione: niente riserva', async () => {
    const { fetchFn, versoTransitous } = rete(() => json({}, 403));
    const risposta = await cerca(fetchFn);
    expect(versoTransitous()).toHaveLength(0);
    expect(risposta.itinerari).toEqual([]);
    expect(risposta.avvisi[0]).toMatch(/^Servizio orari: /);
    expect(risposta.fonte).toBeNull();
    expect(risposta.attribuzione).toBe('');
  });

  it.each([
    [429, 'Servizio orari al limite per oggi'],
    [503, 'Nessun mezzo trovato'],
  ])('entrambe fallite (Google %i)', async (status, avviso) => {
    const risposta = await cerca(rete(() => json({}, status), () => json({}, 500)).fetchFn);
    expect(risposta.avvisi).toEqual([avviso]);
    expect(risposta.itinerari).toEqual([]);
    expect(risposta.fonte).toBeNull();
  });

  it('fonte google forzata: nessuna riserva', async () => {
    const { fetchFn, versoTransitous } = rete(() => json({}, 429));
    const risposta = await cerca(fetchFn, { fonte: 'google' });
    expect(versoTransitous()).toHaveLength(0);
    expect(risposta.avvisi).toEqual(['Servizio orari al limite per oggi']);
  });

  it('fonte transitous forzata: Google non è chiamato, User-Agent con la versione', async () => {
    const { fetchFn, chiamate } = rete();
    const risposta = await cerca(fetchFn, { fonte: 'transitous' });
    expect(risposta.fonte).toBe('transitous');
    expect(chiamate.every((c) => c.url.includes('transitous'))).toBe(true);
    expect(new Headers(chiamate[0].init?.headers).get('User-Agent')).toBe(`orari-mcp/${version} (+https://drivingtech.it)`);
  });

  it('destinazione lontana: primo avviso e prima riga del testo', async () => {
    const lontano = structuredClone(google);
    for (const percorso of lontano.routes) {
      percorso.legs.at(-1)!.endLocation = { latLng: { latitude: 48.2082, longitude: 16.3738 } };
    }
    const risposta = await cerca(rete(() => json(lontano)).fetchFn);
    const km = risposta.destinazione!.distanza_km!;
    expect(km).toBeGreaterThanOrEqual(210);
    expect(km).toBeLessThanOrEqual(220);
    expect(risposta.avvisi[0]).toBe(`Attenzione: la destinazione trovata è a ${km} km da te.`);
    expect(risposta.testo.split('\n')[0]).toBe(risposta.avvisi[0]);
  });

  it('origine testo: nessuna distanza_km, nessun avviso', async () => {
    const risposta = await cerca(rete().fetchFn, { origine: 'Deák Ferenc tér' });
    expect(risposta.destinazione?.distanza_km).toBeUndefined();
    expect(risposta.avvisi).toEqual([]);
  });

  it('log: una riga per fonte, solo fonte, esito e ms', async () => {
    await cerca(rete(() => json({})).fetchFn);
    expect(righe().map((r) => [r.fonte, r.esito])).toEqual([['google', 'vuoto'], ['transitous', 'ok']]);
    for (const riga of righe()) expect(Object.keys(riga)).toEqual(['fonte', 'esito', 'ms']);
    for (const chiamata of log.mock.calls) expect(chiamata).toHaveLength(1);
  });
});
