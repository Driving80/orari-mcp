import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import type { Fetch } from '../src/tipi';

const adesso = () => new Date('2026-12-17T15:00:00Z');
const origine = { lat: 41.871, lon: 12.466 };
const fiumicino = { lat: 41.8003, lon: 12.2389 };
const fine = [{ endLocation: { latLng: { latitude: 41.8003, longitude: 12.2389 } } }];
const autostrada = ['Questo percorso prevede un tratto in autostrada.'];
const percorsi = { routes: [
  { duration: '1440s', staticDuration: '900s', distanceMeters: 20600, description: 'A91', legs: fine, warnings: autostrada },
  { duration: '1560s', staticDuration: '960s', distanceMeters: 20600, description: 'V.le Isacco Newton e A91', legs: fine, warnings: autostrada },
] };

function rete() {
  const partenze: string[] = [];
  const fetchFn = (async (_u: unknown, init?: RequestInit) => {
    const corpo = JSON.parse(String(init?.body));
    if (new Headers(init?.headers).get('X-Goog-FieldMask') === 'routes.duration') {
      partenze.push(corpo.departureTime);
      return new Response(JSON.stringify({ routes: [{ duration: '900s' }] }));
    }
    return new Response(JSON.stringify(percorsi));
  }) as unknown as Fetch;
  return { fetchFn, partenze };
}
const auto = (input: object, f: Fetch) =>
  gestisciAuto(input, (r) => cercaPercorsoAuto(r, { GOOGLE_MAPS_KEY: 'k' }, async () => true, f, adesso), adesso);

describe('ricomposizione C7', () => {
  it('arrivo entro: ora più tarda, durata prevista, niente alternativa uguale', async () => {
    const { fetchFn, partenze } = rete();
    const out = await auto({ origine, destinazione: fiumicino, arrivo_entro: '2026-12-18T08:30:00+01:00' }, fetchFn);
    const testo = out.content[0].text;
    expect(testo.split('\n')[0]).toBe(
      'Per arrivare alle 08:30 parti entro le 08:15: col traffico previsto ci vogliono 15 minuti passando da A91.');
    expect(testo).not.toMatch(/col traffico di ora|Isacco Newton/);
    expect(partenze).toHaveLength(2);
  });

  it('partenza futura: arrivo stimato e niente alternativa uguale', async () => {
    const { fetchFn } = rete();
    const out = await auto({ origine, destinazione: fiumicino, partenza: '2026-12-18T08:00:00+01:00' }, fetchFn);
    const righe = out.content[0].text.split('\n');
    expect(righe[0]).toBe(
      'Partendo alle 08:00 ci vogliono 24 minuti passando da A91, col traffico previsto: arrivi verso le 08:24.');
    expect(righe[1]).toBe('Il traffico previsto aggiunge 9 minuti.');
    expect(out.content[0].text).not.toContain('Isacco Newton');
  });
});
