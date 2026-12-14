import { describe, expect, it } from 'vitest';
import { durataAuto } from '../../src/fonti/google-durata';
import type { Fetch } from '../../src/tipi';

const CHIAVE = 'chiave-finta-123';
const PARTENZA = '2030-05-04T08:30:00+02:00';

function finta(corpo: unknown, status = 200) {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as Fetch;
  return { fetchFn, chiamate };
}

const durata = (fetchFn: Fetch) => durataAuto('Via Inventata 1', 'Piazza Finta', PARTENZA, [], CHIAVE, fetchFn);

describe('durataAuto', () => {
  it('chiede solo la durata del primo percorso alla partenza data', async () => {
    const { fetchFn, chiamate } = finta({ routes: [{ duration: '1500s' }] });
    expect(await durataAuto(
      'Via Inventata 1', { lat: 1.5, lon: 2.5 }, PARTENZA, ['pedaggi', 'autostrade', 'traghetti'], CHIAVE, fetchFn,
    )).toBe(25);
    const { url, init } = chiamate[0]!;
    const headers = new Headers(init.headers);
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(headers.get('X-Goog-Api-Key')).toBe(CHIAVE);
    expect(headers.get('X-Goog-FieldMask')).toBe('routes.duration');
    const corpo = JSON.parse(init.body as string);
    expect(corpo).toMatchObject({
      origin: { address: 'Via Inventata 1' },
      destination: { location: { latLng: { latitude: 1.5, longitude: 2.5 } } },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      computeAlternativeRoutes: false,
      departureTime: PARTENZA,
      routeModifiers: { avoidTolls: true, avoidHighways: true, avoidFerries: true },
    });
    expect(corpo).not.toHaveProperty('extraComputations');
  });

  it('null con HTTP 500', async () => {
    expect(await durata(finta({ routes: [{ duration: '1500s' }] }, 500).fetchFn)).toBeNull();
  });

  it('null senza percorsi o senza durata', async () => {
    expect(await durata(finta({ routes: [] }).fetchFn)).toBeNull();
    expect(await durata(finta({}).fetchFn)).toBeNull();
    expect(await durata(finta({ routes: [{}] }).fetchFn)).toBeNull();
  });

  it('null se la chiamata scade', async () => {
    const fetchFn = (async () => {
      throw new DOMException('scaduto', 'TimeoutError');
    }) as unknown as Fetch;
    expect(await durata(fetchFn)).toBeNull();
  });
});
