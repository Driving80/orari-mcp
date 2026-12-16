import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaParcheggiRisposta } from '../src/parcheggi/regia';
import { gestisciParcheggi } from '../src/parcheggi/strumento';
import { gestisciAuto } from '../src/auto/strumento';
import type { Fetch } from '../src/tipi';

// La posizione come l'ha mandata l'app Claude il 16/12/2026: dentro un testo.
const daApp = '{"lat":41.86101762023281,"lon":12.442544929083846}';
const posti = { places: [
  { displayName: { text: 'Garage Vicino' }, formattedAddress: 'Via Vicina, 1, 00152 Roma RM, Italia', location: { latitude: 41.87, longitude: 12.4425 } },
  { displayName: { text: 'Garage Lontano' }, formattedAddress: 'Via Lontana, 1, 00100 Altrove, Italia', location: { latitude: 41.861, longitude: 12.96 } },
] };

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('ricomposizione C6', () => {
  it('parcheggi: posizione in un testo → una chiamata Places per coordinate, solo il parcheggio entro 2 km', async () => {
    const corpi: string[] = [];
    const fetchFn = (async (_u: string, init: RequestInit) => {
      corpi.push(String(init.body));
      return new Response(JSON.stringify(posti));
    }) as unknown as Fetch;
    let contate = 0;
    const out = await gestisciParcheggi({ vicino_a: daApp },
      (r) => cercaParcheggiRisposta(r, { GOOGLE_MAPS_KEY: 'k' }, async (_f, q) => { contate += q; return true; }, fetchFn));
    expect(contate).toBe(1);
    expect(corpi).toHaveLength(1);
    expect(JSON.parse(corpi[0]).textQuery).toBe('parcheggio');
    const testo = out.content[0].text;
    expect(testo.split('\n')[0]).toMatch(/^Garage Vicino, a [\d,]+ (metri|km), Via Vicina 1\.$/);
    expect(testo).not.toContain('Lontano');
  });

  it('auto: la posizione in un testo arriva alla ricerca come coordinate', async () => {
    const cerca = vi.fn(async () => { throw new Error('fermo qui'); });
    await gestisciAuto({ origine: daApp, destinazione: 'Colosseo, Roma' }, cerca as never);
    expect(cerca).toHaveBeenCalledTimes(1);
    expect((cerca.mock.calls[0] as unknown[])[0]).toMatchObject({
      origine: { lat: 41.86101762023281, lon: 12.442544929083846 }, destinazione: 'Colosseo, Roma',
    });
  });
});
