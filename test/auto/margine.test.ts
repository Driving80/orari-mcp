import { describe, expect, it } from 'vitest';
import { conMargine, margineMin } from '../../src/auto/margine';
import type { PartenzaPerArrivo } from '../../src/auto/tipi';

describe('margineMin', () => {
  it.each([
    [15, 5],
    [16, 5],
    [20, 5],
    [21, 6],
    [120, 30],
  ])('durata %i -> margine %i', (durata, atteso) => {
    expect(margineMin(durata)).toBe(atteso);
  });
});

describe('conMargine', () => {
  const adesso = new Date('2026-12-17T07:00:00Z');

  const base = (extra: Partial<PartenzaPerArrivo> = {}): PartenzaPerArrivo => ({
    arrivo_iso: '2026-12-18T08:30:00+01:00',
    partenza_iso: '2026-12-18T08:14:00+01:00',
    durata_min: 16,
    subito: false,
    ...extra,
  });

  it('anticipa nell\'offset +01:00 e annota il margine', () => {
    const r = conMargine(base(), adesso);
    expect(r).toEqual({
      arrivo_iso: '2026-12-18T08:30:00+01:00',
      partenza_iso: '2026-12-18T08:09:00+01:00',
      durata_min: 16,
      subito: false,
      margine_min: 5,
    });
  });

  it('resta in Z', () => {
    const r = conMargine(base({
      arrivo_iso: '2026-12-18T08:30:00Z',
      partenza_iso: '2026-12-18T08:14:00Z',
    }), adesso);
    expect(r.partenza_iso).toBe('2026-12-18T08:09:00Z');
    expect(r.margine_min).toBe(5);
  });

  it('resta in -03:30', () => {
    const r = conMargine(base({
      arrivo_iso: '2026-12-18T08:30:00-03:30',
      partenza_iso: '2026-12-18T08:14:00-03:30',
    }), adesso);
    expect(r.partenza_iso).toBe('2026-12-18T08:09:00-03:30');
    expect(r.margine_min).toBe(5);
  });

  it('subito invariato', () => {
    const a = base({ subito: true, partenza_iso: '2026-12-17T08:00:00+01:00' });
    expect(conMargine(a, adesso)).toBe(a);
  });

  it('margine che porta a adesso o prima: subito, senza margine_min', () => {
    const a = base({ partenza_iso: '2026-12-17T08:04:00+01:00' });
    const r = conMargine(a, new Date('2026-12-17T07:00:00Z'));
    expect(r).toEqual({
      arrivo_iso: '2026-12-18T08:30:00+01:00',
      partenza_iso: '2026-12-17T08:00:00+01:00',
      durata_min: 16,
      subito: true,
    });
    expect('margine_min' in r).toBe(false);
  });

  it('margine che porta esattamente ad adesso: subito', () => {
    const a = base({ partenza_iso: '2026-12-17T08:05:00+01:00' });
    const r = conMargine(a, new Date('2026-12-17T07:00:00Z'));
    expect(r.subito).toBe(true);
    expect(r.partenza_iso).toBe('2026-12-17T08:00:00+01:00');
  });

  it('conserva durata_di_ora', () => {
    const r = conMargine(base({ durata_di_ora: true }), adesso);
    expect(r).toEqual({
      arrivo_iso: '2026-12-18T08:30:00+01:00',
      partenza_iso: '2026-12-18T08:09:00+01:00',
      durata_min: 16,
      subito: false,
      durata_di_ora: true,
      margine_min: 5,
    });
  });
});
