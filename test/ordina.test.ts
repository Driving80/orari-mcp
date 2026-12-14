import { describe, expect, it } from 'vitest';
import { ordina } from '../src/ordina';
import type { Itinerario, TrattoMezzo, Veicolo } from '../src/tipi';

type Opzioni = {
  arrivo_iso?: string; arrivo?: string; cambi?: number; piedi_m?: number;
  partenza?: string; mezzi?: [Veicolo, string][];
};

function itinerario(o: Opzioni = {}): Itinerario {
  const arrivo = o.arrivo ?? '15:00';
  const arrivo_iso = o.arrivo_iso ?? '2026-12-15T14:00:00Z';
  const partenza = o.partenza ?? '14:30';
  const partenza_iso = `2026-12-15T${partenza}:00+01:00`;
  const tratti = (o.mezzi ?? [['bus', '1']]).map(([veicolo, linea]): TrattoMezzo => ({
    tipo: 'mezzo', veicolo, linea, direzione: 'Centro',
    sale_a: 'A', ora_partenza: partenza, partenza_iso,
    scende_a: 'B', ora_arrivo: arrivo, arrivo_iso,
    fermate: 3, tempo_reale: false,
  }));
  return {
    partenza, arrivo, partenza_iso, arrivo_iso,
    durata_min: 20, cambi: o.cambi ?? 0, piedi_m: o.piedi_m ?? 100, tratti,
  };
}

const alle = (ora: string, o: Opzioni = {}) =>
  itinerario({ arrivo: ora, arrivo_iso: `2026-12-15T${ora}:00+01:00`, ...o });

describe('ordina', () => {
  it('ordina per arrivo, poi cambi, poi piedi', () => {
    const tardi = alle('14:50', { mezzi: [['bus', '1']] });
    const unCambio = alle('14:46', { cambi: 1, mezzi: [['bus', '2']] });
    const diretto = alle('14:46', { cambi: 0, mezzi: [['bus', '3']] });
    expect(ordina([tardi, unCambio, diretto])).toEqual([diretto, unCambio, tardi]);

    const lungo = alle('14:46', { piedi_m: 500, mezzi: [['bus', '4']] });
    const corto = alle('14:46', { piedi_m: 50, mezzi: [['bus', '5']] });
    expect(ordina([lungo, corto])).toEqual([corto, lungo]);
  });

  it('scarta i doppioni', () => {
    const dopo = alle('14:52', { partenza: '14:37', mezzi: [['metro', 'M1']] });
    const prima = alle('14:47', { partenza: '14:32', mezzi: [['metro', 'M1']] });
    expect(ordina([dopo, prima])).toEqual([prima]);
  });

  it('al massimo 3', () => {
    const cinque = ['1', '2', '3', '4', '5'].map((l) => alle(`14:4${l}`, { mezzi: [['bus', l]] }));
    expect(ordina(cinque)).toEqual(cinque.slice(0, 3));
  });

  it('mezzanotte', () => {
    const a = itinerario({ arrivo: '00:10', arrivo_iso: '2026-12-15T23:10:00Z', mezzi: [['bus', '1']] });
    const b = itinerario({ arrivo: '00:20', arrivo_iso: '2026-12-15T23:20:00Z', mezzi: [['bus', '2']] });
    const c = itinerario({ arrivo: '00:30', arrivo_iso: '2026-12-15T23:30:00Z', mezzi: [['bus', '3']] });
    expect(ordina([c, b, a])).toEqual([a, b, c]);
  });

  it('non muta l\'ingresso', () => {
    const ingresso = [alle('14:50', { mezzi: [['bus', '1']] }), alle('14:40', { mezzi: [['bus', '2']] })];
    const copia = structuredClone(ingresso);
    ordina(ingresso);
    expect(ingresso).toEqual(copia);
  });
});
