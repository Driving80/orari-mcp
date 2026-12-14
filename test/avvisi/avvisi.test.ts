import { describe, expect, it } from 'vitest';
import { avvisiDestinazione } from '../../src/avvisi/avvisi';
import { dentroAnello, inZtl } from '../../src/avvisi/ztl';
import dati from '../../src/avvisi/ztl-italia.json';

const DUOMO = { lat: 43.7731, lon: 11.256 };
const NAVONA = { lat: 41.8992, lon: 12.4731 };
const MARE = { lat: 40.0, lon: 11.0 };
const ZTL = 'La destinazione è in una ZTL: controlla permessi e orari.';

describe('inZtl sull\'estratto vero', () => {
  it('vero in piazza del Duomo a Firenze', () => expect(inZtl(DUOMO)).toBe(true));
  it('vero in piazza Navona a Roma', () => expect(inZtl(NAVONA)).toBe(true));
  it('falso in mare', () => expect(inZtl(MARE)).toBe(false));
  it('contiene le relazioni attese', () => {
    const nomi = dati.zone.map((z) => z.nome);
    expect(nomi).toContain('ZTL Settore A');
    expect(nomi).toContain('ZTL Diurna Centro Storico');
  });
});

describe('poligono sintetico', () => {
  // quadrato 0-10 con un buco (2-4) collegato al bordo da un taglio: [lat, lon]
  const anello: [number, number][] = [
    [0, 0], [0, 10], [10, 10], [10, 0], [3, 0], [3, 2], [4, 2], [4, 4], [2, 4], [2, 2], [3, 2], [3, 0], [0, 0],
  ];
  it('dentro il quadrato, fuori dal buco', () => expect(dentroAnello({ lat: 7, lon: 7 }, anello)).toBe(true));
  it('dentro il buco', () => expect(dentroAnello({ lat: 3.5, lon: 3 }, anello)).toBe(false));
  it('fuori dal quadrato', () => expect(dentroAnello({ lat: 12, lon: 5 }, anello)).toBe(false));
});

describe('avvisiDestinazione', () => {
  const inMare = (paese?: string) => avvisiDestinazione({ punto: MARE, preciso: true, paese });

  it('vignetta: AT sì, IT e assente no', () => {
    expect(inMare('AT')).toEqual(['In Austria serve la vignetta autostradale.']);
    expect(inMare('IT')).toEqual([]);
    expect(inMare()).toEqual([]);
  });

  it('ZTL anche con punto non preciso', () => {
    expect(avvisiDestinazione({ punto: DUOMO, preciso: false, paese: 'IT' })).toEqual([ZTL]);
  });

  it('ZTL prima della vignetta', () => {
    expect(avvisiDestinazione({ punto: DUOMO, preciso: true, paese: 'CH' }))
      .toEqual([ZTL, 'In Svizzera serve la vignetta autostradale.']);
  });
});
