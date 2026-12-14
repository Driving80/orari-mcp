import { describe, it, expect, vi } from 'vitest';
import { cercaGoogle } from '../src/fonti/google';
import { cercaTransitous } from '../src/fonti/transitous';
import { ordina } from '../src/ordina';
import { formatta, linkMaps, attribuzione } from '../src/formato';
import type { Richiesta, Fetch, EsitoFonte } from '../src/tipi';
import google from './fixture/google-budapest.json';
import transitous from './fixture/transitous-budapest.json';
import geocode from './fixture/transitous-geocode.json';

const r: Richiesta = { origine: { lat: 47.5045, lon: 19.0540 }, destinazione: 'Széchenyi fürdő, Budapest',
  preferenza: 'veloce', fonte: 'auto' };
const risposta = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });

function catena(e: EsitoFonte) {
  if (!e.ok) throw new Error(e.motivo);
  const itinerari = ordina(e.itinerari);
  return { itinerari, testo: formatta({ fonte: e.fonte, tempo_reale: e.tempo_reale, fuso: e.fuso,
    destinazione: e.destinazione, itinerari, link_maps: linkMaps(r.origine, r.destinazione),
    attribuzione: attribuzione(e.fonte), avvisi: [] }) };
}

describe('ricomposizione onda 1', () => {
  it('Google → ordina → formatta', async () => {
    const log = vi.spyOn(console, 'log');
    const { itinerari, testo } = catena(await cercaGoogle(r, 'chiave', (async () => risposta(google)) as Fetch));
    expect(itinerari).toHaveLength(2);                       // il doppione M1 delle 14:37 è scartato
    expect(testo.split('\n')[0]).toBe('Metro M1 da Bajcsy-Zsilinszky út, direzione Mexikói út: parte alle 14:32, scendi a Széchenyi fürdő alle 14:44. Poi ogni 5 minuti.');
    expect(testo).toContain('Alternative: bus 72 alle 14:35 (arrivo 14:51)');
    expect(testo).toContain('Dati: Google Maps');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/47\.50|Széchenyi/);
  });
  it('Transitous → ordina → formatta, tempo reale', async () => {
    const f = (async (u: string) => risposta(String(u).includes('geocode') ? geocode : transitous)) as Fetch;
    const { testo } = catena(await cercaTransitous(r, 'orari-mcp/0.1.0 (+https://drivingtech.it)', f));
    expect(testo.split('\n')[0]).toContain('parte alle 14:34 (in tempo reale)');
    expect(testo).toContain('Dati: Transitous, transitous.org/sources');
  });
});
