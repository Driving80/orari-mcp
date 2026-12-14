import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaParcheggiRisposta } from '../src/parcheggi/regia';
import { gestisciParcheggi } from '../src/parcheggi/strumento';
import type { Fetch } from '../src/tipi';

const navona = { lat: 41.8992, lon: 12.4731 };
const posti = { places: [
  { displayName: { text: 'Vicolo del Leonetto, 6-14 Parcheggio' }, formattedAddress: 'Vicolo del Leonetto, 6-14, 00186 Roma RM, Italia', location: { latitude: 41.9024023, longitude: 12.4737426 } },
  { displayName: { text: 'Parking Via Giulia' }, formattedAddress: 'V. Bravaria, 8, 00186 Roma RM, Italia', location: { latitude: 41.8964792, longitude: 12.4668073 } },
  { displayName: { text: 'Garage Zanna Silla' }, formattedAddress: 'Via delle Zoccolette, 31, 00186 Roma RM, Italia', location: { latitude: 41.8927536, longitude: 12.4723423 } },
] };
const fetchFn = (async () => new Response(JSON.stringify(posti))) as unknown as Fetch;

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('ricomposizione C5', () => {
  it('Navona: tre righe da ascoltare, nessuna ripetizione, campi di Google intatti', async () => {
    const out = await gestisciParcheggi({ vicino_a: navona },
      (r) => cercaParcheggiRisposta(r, { GOOGLE_MAPS_KEY: 'k' }, async () => true, fetchFn));
    const righe = out.content[0].text.split('\n');
    expect(righe[0]).toMatch(/^Parcheggio in Vicolo del Leonetto 6-14, a \d+ metri\.$/);
    expect(righe[1]).toMatch(/^Parking Via Giulia, a \d+ metri, V\. Bravaria 8\.$/);
    expect(righe[2]).toMatch(/^Garage Zanna Silla, a \d+ metri, Via delle Zoccolette 31\.$/);
    expect(righe[3]).toMatch(/^Mappe: /);
    expect(righe.slice(0, 3).join('\n')).not.toMatch(/00186|Italia/);
    expect(out.structuredContent?.parcheggi[0]).toMatchObject({
      nome: 'Vicolo del Leonetto, 6-14 Parcheggio', indirizzo: 'Vicolo del Leonetto, 6-14, 00186 Roma RM, Italia',
    });
  });
});
