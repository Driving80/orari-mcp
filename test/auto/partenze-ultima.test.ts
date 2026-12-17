import { describe, expect, it, vi } from 'vitest';
import { partenzaPerArrivo } from '../../src/auto/partenze';

const arrivo = '2026-12-18T08:30:00+01:00';
const adesso = new Date('2026-12-17T16:00:00+01:00');

describe('partenza per arrivo: ora più tarda possibile', () => {
  const casi: { nome: string; durataAdesso: number; risposte: Record<string, number | null>; partenza: string; durata: number; chiamate: number }[] = [
    {
      nome: 'parte più tardi con durata prevista minore',
      durataAdesso: 24, risposte: {}, partenza: '2026-12-18T08:15:00+01:00', durata: 15, chiamate: 2,
    },
    {
      nome: 'la durata a p2 cresce e non basta',
      durataAdesso: 24,
      risposte: { '2026-12-18T07:06:00.000Z': 15, '2026-12-18T07:15:00.000Z': 20 },
      partenza: '2026-12-18T08:10:00+01:00', durata: 20, chiamate: 2,
    },
    {
      nome: 'd2 cresce di poco: p3 = arrivo - d2',
      durataAdesso: 25,
      risposte: { '2026-12-18T07:05:00.000Z': 15, '2026-12-18T07:15:00.000Z': 16 },
      partenza: '2026-12-18T08:14:00+01:00', durata: 16, chiamate: 2,
    },
    {
      nome: 'd2 manca: tiene p1',
      durataAdesso: 24,
      risposte: { '2026-12-18T07:06:00.000Z': 15, '2026-12-18T07:15:00.000Z': null },
      partenza: '2026-12-18T08:06:00+01:00', durata: 15, chiamate: 2,
    },
    {
      nome: 'd1 uguale a durataAdesso: nessuna seconda chiamata',
      durataAdesso: 24, risposte: { '2026-12-18T07:06:00.000Z': 24 },
      partenza: '2026-12-18T08:06:00+01:00', durata: 24, chiamate: 1,
    },
    {
      nome: 'ramo di oggi invariato',
      durataAdesso: 20,
      risposte: { '2026-12-18T07:00:00.000Z': 28, '2026-12-18T07:10:00.000Z': 30 },
      partenza: '2026-12-18T08:00:00+01:00', durata: 28, chiamate: 2,
    },
  ];

  it.each(casi)('$nome', async ({ durataAdesso, risposte, partenza, durata, chiamate }) => {
    const durataA = vi.fn(async (iso: string) => (iso in risposte ? risposte[iso] : 15));
    const r = await partenzaPerArrivo(arrivo, durataAdesso, durataA, adesso);
    expect(r.partenza_iso).toBe(partenza);
    expect(r.durata_min).toBe(durata);
    expect(r.subito).toBe(false);
    expect(durataA).toHaveBeenCalledTimes(chiamate);
  });
});
