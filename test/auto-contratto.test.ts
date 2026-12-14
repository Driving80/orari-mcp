import { describe, expect, it } from 'vitest';
import {
  DISTANZA_CONTROLLO_KM, PARTENZE_SCANSIONE_MIN, SOGLIA_RISPARMIO_MIN, SOGLIA_RITARDO_MIN, TETTI,
} from '../src/auto/tipi';

describe('contratto auto', () => {
  it('tetti giornalieri', () => {
    expect(TETTI).toEqual({ routes_enterprise: 30, routes_pro: 150, places: 100 });
  });
  it('soglie e scansione', () => {
    expect([SOGLIA_RITARDO_MIN, SOGLIA_RISPARMIO_MIN, DISTANZA_CONTROLLO_KM]).toEqual([3, 10, 1]);
    expect(PARTENZE_SCANSIONE_MIN).toEqual([30, 60, 90, 120]);
  });
});
