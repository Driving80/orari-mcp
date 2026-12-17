import { describe, expect, it } from 'vitest';
import { componiOrari, offsetRoma } from '../../src/auto/orari-giro';
import type { Leg } from '../../src/auto/tipi';

const leg = (durata_min: number): Leg => ({ durata_min, durata_statica_min: durata_min, distanza_km: 0 });

describe('offsetRoma', () => {
  it('ora solare: +01:00', () => {
    expect(offsetRoma(Date.parse('2026-12-18T07:00:00Z'))).toBe('+01:00');
  });

  it('ora legale: +02:00', () => {
    expect(offsetRoma(Date.parse('2026-07-01T07:00:00Z'))).toBe('+02:00');
  });
});

describe('componiOrari', () => {
  const inizio = Date.parse('2026-12-18T07:00:00Z');
  const legs = [5, 6, 7].map(leg);

  it('orari tappa per tappa in ora di Roma', () => {
    expect(componiOrari(inizio, [30, 0], legs, '+01:00')).toEqual({
      arrivi_iso: ['2026-12-18T08:05:00+01:00', '2026-12-18T08:41:00+01:00'],
      ripartenze_iso: ['2026-12-18T08:35:00+01:00', '2026-12-18T08:41:00+01:00'],
      arrivo_finale_iso: '2026-12-18T08:48:00+01:00',
      guida_min: 18,
      soste_min: 30,
    });
  });

  it('stesso giro con offset Z', () => {
    expect(componiOrari(inizio, [30, 0], legs, 'Z')).toEqual({
      arrivi_iso: ['2026-12-18T07:05:00Z', '2026-12-18T07:41:00Z'],
      ripartenze_iso: ['2026-12-18T07:35:00Z', '2026-12-18T07:41:00Z'],
      arrivo_finale_iso: '2026-12-18T07:48:00Z',
      guida_min: 18,
      soste_min: 30,
    });
  });

  it('giro che passa la mezzanotte: data del giorno dopo', () => {
    const notte = Date.parse('2026-12-18T23:50:00Z');
    expect(componiOrari(notte, [30], [10, 20].map(leg), 'Z')).toEqual({
      arrivi_iso: ['2026-12-19T00:00:00Z'],
      ripartenze_iso: ['2026-12-19T00:30:00Z'],
      arrivo_finale_iso: '2026-12-19T00:50:00Z',
      guida_min: 30,
      soste_min: 30,
    });
  });
});
