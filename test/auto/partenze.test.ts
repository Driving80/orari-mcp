import { describe, expect, it, vi } from 'vitest';
import { partenzaPerArrivo, scansionaPartenze } from '../../src/auto/partenze';

const base = new Date('2026-12-15T06:00:00Z');

describe('scansione', () => {
  it('chiama a +30, +60, +90, +120 minuti e calcola il risparmio', async () => {
    const durataA = vi.fn(async (iso: string) => (iso === '2026-12-15T07:00:00.000Z' ? 25 : 38));
    const r = await scansionaPartenze(base, 40, durataA);
    expect(durataA.mock.calls.map(([iso]) => iso)).toEqual([
      '2026-12-15T06:30:00.000Z', '2026-12-15T07:00:00.000Z',
      '2026-12-15T07:30:00.000Z', '2026-12-15T08:00:00.000Z',
    ]);
    expect(r[0]).toEqual({ tra_min: 30, durata_min: 38, risparmio_min: 2 });
    expect(r[1]).toEqual({ tra_min: 60, durata_min: 25, risparmio_min: 15 });
  });

  it('scarta le risposte null', async () => {
    const r = await scansionaPartenze(base, 40, async (iso) =>
      iso === '2026-12-15T07:30:00.000Z' ? null : 40);
    expect(r.map((p) => p.tra_min)).toEqual([30, 60, 120]);
  });
});

describe('partenza per arrivo', () => {
  const durate = (...d: (number | null)[]) => vi.fn(async (_iso: string) => d.shift() ?? null);

  it('arrivo con offset: due chiamate e stesso offset', async () => {
    const durataA = durate(45, 44);
    const r = await partenzaPerArrivo('2026-12-15T09:00:00+01:00', 40, durataA, base);
    expect(r).toEqual({
      arrivo_iso: '2026-12-15T09:00:00+01:00', partenza_iso: '2026-12-15T08:15:00+01:00',
      durata_min: 44, subito: false,
    });
    expect(durataA.mock.calls.map(([iso]) => iso)).toEqual([
      '2026-12-15T07:20:00.000Z', '2026-12-15T07:15:00.000Z',
    ]);
  });

  it('offset negativo e secondi a zero', async () => {
    const r = await partenzaPerArrivo('2026-12-15T09:00:45-03:30', 40, durate(40), base);
    expect(r.arrivo_iso).toBe('2026-12-15T09:00:00-03:30');
    expect(r.partenza_iso).toBe('2026-12-15T08:20:00-03:30');
  });

  it('arrivo in Z resta Z', async () => {
    const r = await partenzaPerArrivo('2026-12-15T09:00:00Z', 40, durate(38), base);
    expect(r).toEqual({
      arrivo_iso: '2026-12-15T09:00:00Z', partenza_iso: '2026-12-15T08:20:00Z',
      durata_min: 38, subito: false,
    });
  });

  it('se Google non risponde tiene la durata di adesso', async () => {
    const durataA = durate(null);
    const r = await partenzaPerArrivo('2026-12-15T09:00:00Z', 40, durataA, base);
    expect(r).toMatchObject({ partenza_iso: '2026-12-15T08:20:00Z', durata_min: 40 });
    expect(durataA).toHaveBeenCalledTimes(1);
  });

  it('se la seconda chiamata manca usa la prima durata', async () => {
    const r = await partenzaPerArrivo('2026-12-15T09:00:00Z', 40, durate(45, null), base);
    expect(r).toMatchObject({ partenza_iso: '2026-12-15T08:15:00Z', durata_min: 45 });
  });

  it('già tardi: subito, nessuna chiamata', async () => {
    const durataA = durate();
    const r = await partenzaPerArrivo(
      '2026-12-15T09:00:00+01:00', 40, durataA, new Date('2026-12-15T07:30:20Z'));
    expect(r).toEqual({
      arrivo_iso: '2026-12-15T09:00:00+01:00', partenza_iso: '2026-12-15T08:30:00+01:00',
      durata_min: 40, subito: true,
    });
    expect(durataA).not.toHaveBeenCalled();
  });

  it('la partenza ricalcolata è già passata: subito, senza seconda chiamata', async () => {
    const durataA = durate(70);
    const r = await partenzaPerArrivo('2026-12-15T07:00:00Z', 40, durataA, base);
    expect(r).toMatchObject({ partenza_iso: '2026-12-15T06:00:00Z', durata_min: 70, subito: true });
    expect(durataA).toHaveBeenCalledTimes(1);
  });
});
