import { describe, it, expect } from 'vitest';
import { gestisciItinerari } from '../src/strumento';
import { cercaItinerari } from '../src/orari';
import type { Fetch } from '../src/tipi';
import google from './fixture/google-budapest.json';
import googleVuoto from './fixture/google-vuoto.json';
import transitous from './fixture/transitous-budapest.json';
import geocode from './fixture/transitous-geocode.json';

const urlDi = (x: unknown): string =>
  typeof x === 'string' ? x : x instanceof URL ? x.href : (x as Request).url;
const json = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status });

function instrada(f: { google: unknown; transitous: unknown; geocode: unknown }): Fetch {
  return (async (x: unknown) => {
    const u = urlDi(x);
    if (u.includes('routes.googleapis.com')) return typeof f.google === 'number' ? json({}, f.google) : json(f.google);
    if (u.includes('geocode')) return json(f.geocode);
    if (u.includes('api.transitous.org')) return json(f.transitous);
    throw new Error('URL inatteso: ' + u);
  }) as Fetch;
}

const ingresso = { origine: { lat: 47.5045, lon: 19.054 }, destinazione: 'Széchenyi fürdő, Budapest' };
const env = { GOOGLE_MAPS_KEY: 'k' };
const cercaCon = (f: Fetch) => (r: Parameters<typeof cercaItinerari>[0]) => cercaItinerari(r, env, f);

describe('ricomposizione onda 2', () => {
  it('Google vuoto → Transitous, dal tool alla risposta', async () => {
    const out = await gestisciItinerari(ingresso, cercaCon(instrada({ google: googleVuoto, transitous, geocode })));
    expect(out.isError).toBeFalsy();
    expect(out.structuredContent?.fonte).toBe('transitous');
    expect(out.structuredContent?.avvisi).toEqual([]); // la riserva non si annuncia a voce
    expect(out.content[0].text.split('\n')[0]).toContain('parte alle 14:34 (in tempo reale)');
    expect(out.content[0].text).toContain('Dati: Transitous, transitous.org/sources');
  });

  it('Google ok → niente riserva', async () => {
    const out = await gestisciItinerari(ingresso, cercaCon(instrada({ google, transitous, geocode })));
    expect(out.structuredContent?.fonte).toBe('google');
    expect(out.content[0].text.split('\n')[0]).toBe(
      'Metro M1 da Bajcsy-Zsilinszky út, direzione Mexikói út: parte alle 14:32, scendi a Széchenyi fürdő alle 14:44. Poi ogni 5 minuti.',
    );
  });

  it('Google in quota → Transitous', async () => {
    const out = await gestisciItinerari(ingresso, cercaCon(instrada({ google: 429, transitous, geocode })));
    expect(out.structuredContent?.fonte).toBe('transitous');
  });

  it('Google con chiave sbagliata → nessuna riserva, avviso in testa', async () => {
    const out = await gestisciItinerari(ingresso, cercaCon(instrada({ google: 403, transitous, geocode })));
    expect(out.structuredContent?.itinerari).toEqual([]);
    expect(out.content[0].text.split('\n')[0]).toMatch(/^Servizio orari: /);
  });
});
