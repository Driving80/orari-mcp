import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaPercorsoAuto } from '../../src/auto/regia';
import type { Fascia, RichiestaAuto } from '../../src/auto/tipi';
import type { Fetch } from '../../src/tipi';

const DUOMO = { lat: 43.7731, lon: 11.256 };
const ADESSO = () => new Date('2026-12-15T07:00:00Z');
const ZTL = 'La destinazione è in una ZTL: controlla permessi e orari.';
const env = { GOOGLE_MAPS_KEY: 'k' };

const percorso = (extra: object = {}) => ({
  duration: '2400s', staticDuration: '1800s', distanceMeters: 20000,
  legs: [{ endLocation: { latLng: { latitude: DUOMO.lat, longitude: DUOMO.lon } } }], ...extra,
});
const json = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status });

function finto(opzioni: { routes?: unknown[]; status?: number; geocode?: unknown[] } = {}) {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url: String(url), init });
    if (String(url).includes('transitous')) return json(opzioni.geocode ?? []);
    return json({ routes: opzioni.routes ?? [percorso()] }, opzioni.status);
  }) as unknown as Fetch;
  return { chiamate, fetchFn };
}

function tetto(rimaste: Partial<Record<Fascia, number>> = {}) {
  const resto: Record<Fascia, number> = { routes_enterprise: 30, routes_pro: 150, places: 100, ...rimaste };
  const consumate: [Fascia, number][] = [];
  const consuma = async (f: Fascia, n: number) => {
    if (n > resto[f]) return false;
    resto[f] -= n;
    consumate.push([f, n]);
    return true;
  };
  return { consumate, consuma };
}

const richiesta = (extra: Partial<RichiestaAuto> = {}): RichiestaAuto =>
  ({ origine: 'Prato', destinazione: DUOMO, evita: [], confronta_partenze: false, ...extra });

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('cercaPercorsoAuto', () => {
  it('destinazione in coordinate nella ZTL: avviso, niente Transitous né vignetta', async () => {
    const f = finto({ routes: [percorso({ warnings: ['Questo percorso include pedaggi.', 'Questo percorso prevede un tratto in autostrada.'] }), percorso()] });
    const t = tetto();
    const r = await cercaPercorsoAuto(richiesta(), env, t.consuma, f.fetchFn, ADESSO);
    expect(r.avvisi).toEqual([ZTL]);
    expect(f.chiamate).toHaveLength(1);
    expect(f.chiamate[0].url).not.toContain('transitous');
    expect(String(f.chiamate[0].init.body)).not.toContain('TOLLS');
    expect(t.consumate).toEqual([['routes_pro', 1]]);
    expect(r.percorsi.map((p) => p.pedaggio)).toEqual([{ presente: true }, { presente: false }]);
    expect(r.pedaggi_controllati).toBe(true);
    expect(r.orario_futuro).toBe(false);
    expect(r.attribuzione).toBe('Dati: Google Maps · ZTL: © OpenStreetMap');
    expect(r.testo.split('\n')).toContain(ZTL);
    expect(JSON.parse(log.mock.calls[0][0] as string)).toEqual({ fonte: 'google-auto', esito: 'ok', ms: expect.any(Number) });
  });

  it('punto lontano dall\'arrivo di Google: nessun avviso', async () => {
    const lontano = { legs: [{ endLocation: { latLng: { latitude: 43.8, longitude: 11.3 } } }] };
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, finto({ routes: [percorso(lontano)] }).fetchFn, ADESSO);
    expect(r.avvisi).toEqual([]);
  });

  it('geocoder PLACE città: nessun avviso', async () => {
    const f = finto({ geocode: [{ type: 'PLACE', name: 'Firenze', category: 'none', ...DUOMO, country: 'IT' }] });
    const r = await cercaPercorsoAuto(richiesta({ destinazione: 'Firenze' }), env, tetto().consuma, f.fetchFn, ADESSO);
    expect(f.chiamate.some((c) => c.url.includes('transitous'))).toBe(true);
    expect(r.avvisi).toEqual([]);
    expect(r.attribuzione).toBe('Dati: Google Maps');
  });

  it('indirizzo preciso in Svizzera: vignetta, User-Agent e origine per il geocoder', async () => {
    const lugano = { lat: 46.0037, lon: 8.9511 };
    const f = finto({
      routes: [percorso({ legs: [{ endLocation: { latLng: { latitude: lugano.lat, longitude: lugano.lon } } }] })],
      geocode: [{ type: 'ADDRESS', name: 'Via Prova 1', ...lugano, country: 'ch' }],
    });
    const r = await cercaPercorsoAuto(richiesta({ origine: DUOMO, destinazione: 'Via Prova 1' }), env, tetto().consuma, f.fetchFn, ADESSO);
    expect(r.avvisi).toEqual(['In Svizzera serve la vignetta autostradale.']);
    const geo = f.chiamate.find((c) => c.url.includes('transitous'))!;
    expect(new URL(geo.url).searchParams.get('place')).toBe('43.7731,11.256');
    expect((geo.init.headers as Record<string, string>)['User-Agent']).toMatch(/^orari-mcp\/.+ \(\+https:\/\/drivingtech\.it\)$/);
  });

  it('confronta_partenze con 3 chiamate rimaste: avviso dopo la ZTL, nessuna scansione', async () => {
    const f = finto();
    const r = await cercaPercorsoAuto(richiesta({ confronta_partenze: true }), env, tetto({ routes_pro: 4 }).consuma, f.fetchFn, ADESSO);
    expect(r.avvisi).toEqual([ZTL, 'Confronto delle partenze non disponibile oggi.']);
    expect(r.partenze).toEqual([]);
    expect(f.chiamate).toHaveLength(1);
  });

  it('confronta_partenze nel tetto: quattro scansioni dalla partenza data', async () => {
    const f = finto();
    const t = tetto();
    const r = await cercaPercorsoAuto(
      richiesta({ confronta_partenze: true, partenza: '2026-12-15T10:00:00+01:00' }), env, t.consuma, f.fetchFn, ADESSO);
    expect(r.partenze.map((p) => p.tra_min)).toEqual([30, 60, 90, 120]);
    expect(JSON.parse(String(f.chiamate[1].init.body)).departureTime).toBe('2026-12-15T09:30:00.000Z');
    expect(t.consumate).toEqual([['routes_pro', 1], ['routes_pro', 4]]);
    expect(r.orario_futuro).toBe(true);
  });

  it('arrivo_entro: calcola la partenza; senza tetto avvisa', async () => {
    const chiesta = richiesta({ arrivo_entro: '2026-12-15T12:00:00+01:00' });
    const t = tetto();
    const r = await cercaPercorsoAuto(chiesta, env, t.consuma, finto().fetchFn, ADESSO);
    expect(r.partenza_per_arrivo?.partenza_iso).toBe('2026-12-15T11:20:00+01:00');
    expect(t.consumate).toEqual([['routes_pro', 1], ['routes_pro', 2]]);
    const f = finto();
    const senza = await cercaPercorsoAuto(chiesta, env, tetto({ routes_pro: 2 }).consuma, f.fetchFn, ADESSO);
    expect(senza.avvisi).toEqual([ZTL, "L'orario di partenza non è calcolabile oggi."]);
    expect(senza.partenza_per_arrivo).toBeNull();
    expect(f.chiamate).toHaveLength(1);
  });

  it('tetto esaurito: nessuna chiamata', async () => {
    const f = finto();
    const r = await cercaPercorsoAuto(richiesta(), env, tetto({ routes_pro: 0 }).consuma, f.fetchFn, ADESSO);
    expect(f.chiamate).toHaveLength(0);
    expect(r.avvisi).toEqual(['Servizio orari al limite per oggi']);
    expect(r.pedaggi_controllati).toBe(false);
  });

  it.each([
    [429, ['Servizio orari al limite per oggi']],
    [403, ['Servizio orari: Google Routes ha risposto HTTP 403']],
    [500, ['Servizio orari non disponibile']],
  ])('HTTP %i da Google', async (status, avvisi) => {
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, finto({ status }).fetchFn, ADESSO);
    expect(r.avvisi).toEqual(avvisi);
    expect(r.percorsi).toEqual([]);
  });

  it('errore del server di Google: servizio non disponibile, non "nessun percorso"', async () => {
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, finto({ status: 500 }).fetchFn, ADESSO);
    expect(r.testo).toContain('Servizio orari non disponibile');
    expect(r.testo).not.toContain('Nessun percorso in auto trovato.');
  });

  const PEDAGGIO = 'Il percorso prevede il pagamento di pedaggi.';
  const AUTOSTRADA = 'Questo percorso prevede un tratto in autostrada.';
  const A_PAGAMENTO = 'Il percorso entra in una zona a pagamento o a traffico limitato: controlla permessi e orari.';
  const MARE = { lat: 42.5, lon: 10 };

  it('pedaggio e autostrada: pedaggio vero', async () => {
    const f = finto({ routes: [percorso({ warnings: [PEDAGGIO, AUTOSTRADA] })] });
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, f.fetchFn, ADESSO);
    expect(r.percorsi[0]!.pedaggio?.presente).toBe(true);
    expect(r.testo).toContain("C'è un pedaggio.");
    expect(r.avvisi).not.toContain(A_PAGAMENTO);
  });

  it('solo avviso pedaggio fuori dalle ZTL note: zona a pagamento, prima degli avvisi dei tetti', async () => {
    const f = finto({ routes: [percorso({ warnings: [PEDAGGIO] })] });
    const r = await cercaPercorsoAuto(
      richiesta({ destinazione: MARE, confronta_partenze: true }), env, tetto({ routes_pro: 1 }).consuma, f.fetchFn, ADESSO);
    expect(r.percorsi[0]!.pedaggio?.presente).toBe(false);
    expect(r.testo).not.toContain("C'è un pedaggio.");
    expect(r.testo).toContain(A_PAGAMENTO);
    expect(r.avvisi).toEqual([A_PAGAMENTO, 'Confronto delle partenze non disponibile oggi.']);
    expect(r.attribuzione).toBe('Dati: Google Maps');
  });

  it('solo avviso pedaggio con ZTL nota: basta l\'avviso ZTL', async () => {
    const f = finto({ routes: [percorso({ warnings: [PEDAGGIO] })] });
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, f.fetchFn, ADESSO);
    expect(r.avvisi).toEqual([ZTL]);
    expect(r.testo).not.toContain("C'è un pedaggio.");
  });

  it('pedaggio solo nell\'alternativa: la sua riga lo dice', async () => {
    const f = finto({ routes: [percorso(), percorso({ warnings: [PEDAGGIO, AUTOSTRADA] })] });
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, f.fetchFn, ADESSO);
    expect(r.percorsi.map((p) => p.pedaggio?.presente)).toEqual([false, true]);
    expect(r.testo).toContain(', con pedaggio');
  });

  it('zero percorsi da Google: nessun percorso trovato', async () => {
    const f = (async () => json({})) as unknown as Fetch;
    const r = await cercaPercorsoAuto(richiesta(), env, tetto().consuma, f, ADESSO);
    expect(r.testo).toContain('Nessun percorso in auto trovato.');
  });
});
