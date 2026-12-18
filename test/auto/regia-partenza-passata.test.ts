import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaPercorsoAuto } from '../../src/auto/regia';
import type { RichiestaAuto } from '../../src/auto/tipi';
import type { Fetch } from '../../src/tipi';

const DUOMO = { lat: 43.7731, lon: 11.256 };
const ADESSO = () => new Date('2026-12-15T07:00:30Z');
const env = { GOOGLE_MAPS_KEY: 'k' };

const percorso = () => ({
  duration: '2400s', staticDuration: '1800s', distanceMeters: 20000,
  legs: [{ endLocation: { latLng: { latitude: DUOMO.lat, longitude: DUOMO.lon } } }],
});

function finto() {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url: String(url), init });
    return new Response(JSON.stringify({ routes: [percorso()] }), { status: 200 });
  }) as unknown as Fetch;
  return { chiamate, fetchFn };
}

const consuma = async () => true;

const richiesta = (extra: Partial<RichiestaAuto> = {}): RichiestaAuto =>
  ({ origine: 'Prato', destinazione: DUOMO, evita: [], confronta_partenze: false, ...extra });

const corpo = (f: ReturnType<typeof finto>) =>
  JSON.parse(String(f.chiamate[0].init.body)) as Record<string, unknown>;

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('cercaPercorsoAuto con partenza non futura', () => {
  it('partenza di 30 s fa: a Google nessun departureTime, il resto della risposta non cambia', async () => {
    const f = finto();
    const r = await cercaPercorsoAuto(richiesta({ partenza: '2026-12-15T08:00:00+01:00' }), env, consuma, f.fetchFn, ADESSO);
    expect(f.chiamate).toHaveLength(1);
    expect(corpo(f)).not.toHaveProperty('departureTime');
    expect(r.orario_futuro).toBe(false);
    expect(r.partenza_iso).toBeUndefined();
    expect(r.percorsi).toHaveLength(1);
  });

  it('partenza uguale ad adesso: a Google nessun departureTime', async () => {
    const f = finto();
    const r = await cercaPercorsoAuto(richiesta({ partenza: '2026-12-15T08:00:30+01:00' }), env, consuma, f.fetchFn, ADESSO);
    expect(corpo(f)).not.toHaveProperty('departureTime');
    expect(r.orario_futuro).toBe(false);
  });

  it('partenza futura di 20 min: departureTime così com\'è, come oggi', async () => {
    const f = finto();
    const r = await cercaPercorsoAuto(richiesta({ partenza: '2026-12-15T08:20:00+01:00' }), env, consuma, f.fetchFn, ADESSO);
    expect(corpo(f).departureTime).toBe('2026-12-15T08:20:00+01:00');
    expect(r.orario_futuro).toBe(true);
    expect(r.partenza_iso).toBe('2026-12-15T08:20:00+01:00');
  });
});
