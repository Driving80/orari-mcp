import { describe, expect, it } from 'vitest';
import { avvisiGiro } from '../../src/auto/avvisi-tappe';
import type { Coordinate, Fetch } from '../../src/tipi';

const NAVONA = { lat: 41.8992, lon: 12.4731 };
const MARE = { lat: 40.0, lon: 11.0 };
const DUOMO = { lat: 43.7731, lon: 11.256 };
const ZTL = 'La destinazione è in una ZTL: controlla permessi e orari.';

const json = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });

function finto(risposte: (unknown[] | null)[]) {
  let n = 0;
  const fetchFn = (async () => {
    const r = risposte[n++] ?? [];
    return r === null ? json(null) : json(r);
  }) as unknown as Fetch;
  return fetchFn;
}

const muto = (async () => { throw new Error('rete'); }) as unknown as Fetch;

describe('avvisiGiro', () => {
  it('due tappe in ZTL e destinazione fuori', async () => {
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: NAVONA },
      { nome: 'la tappa 2', luogo: NAVONA },
      { nome: 'la destinazione', luogo: MARE },
    ], undefined, 'ua', muto);
    expect(avvisi).toEqual([
      'La tappa 1 è in una ZTL: controlla permessi e orari.',
      'La tappa 2 è in una ZTL: controlla permessi e orari.',
    ]);
  });

  it('tappa e destinazione in ZTL, con la frase di oggi per la destinazione', async () => {
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: DUOMO },
      { nome: 'la destinazione', luogo: NAVONA },
    ], undefined, 'ua', muto);
    expect(avvisi).toEqual([
      'La tappa 1 è in una ZTL: controlla permessi e orari.',
      ZTL,
    ]);
  });

  it('vignetta una volta sola con due tappe in Austria', async () => {
    const arrivo: Coordinate = { lat: 48.2, lon: 16.37 };
    const geocode = { type: 'ADDRESS', name: 'Via Prova 1', lat: 48.2, lon: 16.37, country: 'at' };
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: 'Via Prova 1', arrivo },
      { nome: 'la tappa 2', luogo: 'Via Prova 2', arrivo },
    ], undefined, 'ua', finto([[geocode], [geocode]]));
    expect(avvisi).toEqual(['In Austria serve la vignetta autostradale.']);
  });

  it('ZTL prima della vignetta nella stessa fermata', async () => {
    const geocode = { type: 'ADDRESS', name: 'Via Prova 1', ...NAVONA, country: 'at' };
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: 'Via Prova 1', arrivo: NAVONA },
    ], undefined, 'ua', finto([[geocode]]));
    expect(avvisi).toEqual([
      'La tappa 1 è in una ZTL: controlla permessi e orari.',
      'In Austria serve la vignetta autostradale.',
    ]);
  });

  it('testo non preciso o oltre 1 km: niente', async () => {
    const nonPreciso = { type: 'PLACE', name: 'Roma', category: 'none', ...NAVONA, country: 'IT' };
    const lontano = { type: 'ADDRESS', name: 'Via Lontana', ...NAVONA, country: 'IT' };
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: 'Roma', arrivo: NAVONA },
      { nome: 'la tappa 2', luogo: 'Via Lontana', arrivo: MARE },
    ], undefined, 'ua', finto([[nonPreciso], [lontano]]));
    expect(avvisi).toEqual([]);
  });

  it('geocoder muto: niente', async () => {
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: 'Via Prova 1', arrivo: NAVONA },
    ], undefined, 'ua', muto);
    expect(avvisi).toEqual([]);
  });

  it('fermata testo senza arrivo: niente, geocoder non chiamato', async () => {
    let chiamate = 0;
    const fetchFn = (async () => { chiamate++; return json([]); }) as unknown as Fetch;
    const avvisi = await avvisiGiro([
      { nome: 'la tappa 1', luogo: 'Via Prova 1' },
    ], undefined, 'ua', fetchFn);
    expect(avvisi).toEqual([]);
    expect(chiamate).toBe(0);
  });
});
