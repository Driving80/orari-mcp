import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import { gestisciParcheggi } from '../src/parcheggi/strumento';
import { cercaParcheggiRisposta } from '../src/parcheggi/regia';
import { opzioniAccesso } from '../src/accesso-opzioni';
import type { Fascia } from '../src/auto/tipi';
import type { Fetch } from '../src/tipi';

const urlDi = (x: unknown) => (typeof x === 'string' ? x : x instanceof URL ? x.href : (x as Request).url);
const json = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
const fine = (lat: number, lon: number) => [{ endLocation: { latLng: { latitude: lat, longitude: lon } } }];
const routes = (lat: number, lon: number, pedaggio = true) => ({ routes: [
  { duration: '2280s', staticDuration: '1740s', distanceMeters: 31000, description: 'A1', legs: fine(lat, lon),
    warnings: pedaggio ? ['Il percorso prevede il pagamento di pedaggi.', 'Questo percorso prevede un tratto in autostrada.'] : [] },
] });

function rete(googleRoutes: unknown, geocode: unknown, places: unknown[] = []) {
  const chiamate: { url: string; corpo: any }[] = [];
  const fetchFn = (async (x: unknown, init?: RequestInit) => {
    const url = urlDi(x);
    chiamate.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes('routes.googleapis.com')) return json(googleRoutes);
    if (url.includes('api.transitous.org')) return json(geocode);
    if (url.includes('places.googleapis.com')) return json(places.shift());
    throw new Error('URL inatteso: ' + url);
  }) as unknown as Fetch;
  return { fetchFn, chiamate };
}
function contatore(tetti: Partial<Record<Fascia, number>>) {
  const usate: Record<string, number> = {};
  return async (f: Fascia, q: number) => {
    const limite = tetti[f] ?? 1000;
    if ((usate[f] ?? 0) + q > limite) return false;
    usate[f] = (usate[f] ?? 0) + q;
    return true;
  };
}
const env = { GOOGLE_MAPS_KEY: 'k' };
const auto = (input: object, f: Fetch, c = contatore({})) =>
  gestisciAuto(input, (r) => cercaPercorsoAuto(r, env, c, f, () => new Date('2026-12-15T07:00:00Z')),
    () => new Date('2026-12-15T07:00:00Z'));

describe('ricomposizione onda 2', () => {
  it('Firenze Duomo: ZTL, pedaggio, link e attribuzione', async () => {
    const { fetchFn } = rete(routes(43.7735, 11.2562), [{ type: 'ADDRESS', name: 'Piazza del Duomo', lat: 43.7731, lon: 11.256, country: 'IT' }]);
    const out = await auto({ origine: 'Prato', destinazione: 'Piazza del Duomo, Firenze' }, fetchFn);
    const t = out.content[0].text;
    expect(t).toContain('La destinazione è in una ZTL: controlla permessi e orari.');
    expect(t).toContain("C'è un pedaggio.");
    expect(t).toContain('travelmode=driving');
    expect(t.split('\n').at(-1)).toBe('Dati: Google Maps · ZTL: © OpenStreetMap');
  });

  it('geocoder lontano dall\'arrivo di Google: nessun avviso', async () => {
    const { fetchFn } = rete(routes(43.7735, 11.2562), [{ type: 'ADDRESS', name: 'X', lat: 43.82, lon: 11.256, country: 'IT' }]);
    const t = (await auto({ origine: 'Prato', destinazione: 'Piazza del Duomo, Firenze' }, fetchFn)).content[0].text;
    expect(t).not.toContain('ZTL');
  });

  it('Vienna: vignetta, nessun pedaggio, nessuna richiesta Enterprise', async () => {
    const { fetchFn, chiamate } = rete(routes(48.2, 16.37, false), [{ type: 'ADDRESS', name: 'Stephansplatz', lat: 48.2, lon: 16.37, country: 'AT' }]);
    const t = (await auto({ origine: 'Graz', destinazione: 'Stephansplatz, Wien' }, fetchFn, contatore({ routes_enterprise: 0 }))).content[0].text;
    const google = chiamate.find((c) => c.url.includes('routes.googleapis.com'))!;
    expect(google.corpo.extraComputations).toBeUndefined();
    expect(t).toContain('In Austria serve la vignetta autostradale.');
    expect(t).not.toContain('pedaggio');
  });

  it('tetto Pro finito: nessuna chiamata a Google', async () => {
    const { fetchFn, chiamate } = rete(routes(0, 0), []);
    const t = (await auto({ origine: 'A', destinazione: 'B' }, fetchFn, contatore({ routes_pro: 0 }))).content[0].text;
    expect(chiamate.filter((c) => c.url.includes('googleapis'))).toHaveLength(0);
    expect(t).toContain('Servizio orari al limite per oggi');
  });

  it('parcheggi da testo: due chiamate Places contate, prima riga il parcheggio', async () => {
    const centro = { places: [{ location: { latitude: 41.8992, longitude: 12.4731 } }] };
    const vicini = { places: [{ displayName: { text: 'Garage Navona' }, formattedAddress: 'Via X 1, Roma', location: { latitude: 41.8995, longitude: 12.4735 } }] };
    const { fetchFn } = rete({}, [], [centro, vicini]);
    let contate = 0;
    const out = await gestisciParcheggi({ vicino_a: 'piazza Navona, Roma' },
      (r) => cercaParcheggiRisposta(r, env, async (f, q) => { contate += f === 'places' ? q : 0; return true; }, fetchFn));
    expect(contate).toBe(2);
    expect(out.content[0].text.split('\n')[0]).toBe('Garage Navona, a 50 metri, Via X 1, Roma.');
  });

  it('accesso: scadenza scorrevole e chiave macchina', async () => {
    expect(opzioniAccesso.refreshTokenIdleTTL).toBe(7_776_000);
    const k = 'b'.repeat(64);
    expect(await opzioniAccesso.resolveExternalToken({ token: k, env: { CHIAVE_MACCHINA_KITT: k } } as never))
      .toMatchObject({ props: { client: 'kitt' } });
  });
});
