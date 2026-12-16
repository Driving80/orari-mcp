import { describe, expect, it, vi } from 'vitest';
import { distanzaKm } from '../../src/geo';
import { cercaParcheggi } from '../../src/parcheggi/places';
import type { Fetch } from '../../src/tipi';

const CENTRO = { lat: 41.861, lon: 12.4425 };
const RAGGIO_TERRA_KM = 6371;

/** Posto a `metri` dal centro, verso nord (stessa longitudine). */
const posto = (nome: string, metri: number) => ({
  displayName: { text: nome },
  formattedAddress: `Via Finta ${nome}, Borgo`,
  location: {
    latitude: CENTRO.lat + (metri / 1000 / RAGGIO_TERRA_KM) * (180 / Math.PI),
    longitude: CENTRO.lon,
  },
});

/** Distanza arrotondata a 10 m, la stessa che finisce nella risposta. */
const arrotondata = (lat: number): number =>
  Math.round(distanzaKm(CENTRO, { lat, lon: CENTRO.lon }) * 100) * 10;

/** fetch finto: un'unica risposta con i posti dati. */
function finto(places: object[]) {
  return vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ places })));
}
const come = (f: ReturnType<typeof finto>) => f as unknown as Fetch;

const cerca = (metri: number[], quanti = 3) =>
  cercaParcheggi({ vicino_a: CENTRO, quanti }, 'k', come(finto(metri.map((m, i) => posto(`P${i}`, m)))));

describe('cercaParcheggi: tetto dei 2 km', () => {
  it('le coordinate costruite danno le distanze arrotondate volute', () => {
    for (const m of [100, 200, 300, 400, 500, 1900, 2000, 2100, 43000, 3851000]) {
      expect(arrotondata(posto('x', m).location.latitude)).toBe(m);
    }
  });

  it.each([
    ['~300 m, ~1900 m, ~43 km, ~2100 m', [300, 1900, 43000, 2100], [300, 1900]],
    ['~43 km, ~3851 km', [43000, 3851000], []],
    ['~100 m, ~43 km, ~200 m, ~400 m, ~500 m', [100, 43000, 200, 400, 500], [100, 200, 400]],
    ['distanza arrotondata esattamente 2000', [2000], [2000]],
  ])('%s', async (_nome, metri, attesi) => {
    const esito = await cerca(metri);
    expect(esito.ok).toBe(true);
    if (!esito.ok) return;
    expect(esito.parcheggi.map((p) => p.distanza_m)).toEqual(attesi);
  });

  it('nessuno entro il tetto: elenco vuoto, non un errore', async () => {
    const esito = await cerca([43000, 3851000]);
    expect(esito).toEqual({ ok: true, centro: CENTRO, parcheggi: [] });
  });

  it('il filtro precede il taglio a quanti', async () => {
    const esito = await cerca([100, 43000, 200, 400, 500], 2);
    if (!esito.ok) throw new Error(esito.dettaglio);
    expect(esito.parcheggi.map((p) => p.distanza_m)).toEqual([100, 200]);
  });
});
