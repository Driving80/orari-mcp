import { describe, expect, it } from 'vitest';
import { formattaParcheggi } from '../../src/parcheggi/formato';

const p = (nome: string, distanza_m: number) => ({
  nome, indirizzo: 'Via Finta 1', punto: { lat: 45, lon: 9 }, distanza_m, link_maps: `https://mappe.test/${distanza_m}`,
});

describe('formattaParcheggi', () => {
  it('nome e distanza', () => {
    const testo = formattaParcheggi({
      parcheggi: [p('Garage Navona', 50), p('Saba Piazza Cavour', 1250), p('AUTORIMESSA Blu', 1000)],
      avvisi: ['Avviso inventato.'],
      attribuzione: 'Dati: Google Maps',
    });
    expect(testo).toBe([
      'Garage Navona, a 50 metri, Via Finta 1.',
      'Parcheggio Saba Piazza Cavour, a 1,3 km, Via Finta 1.',
      'AUTORIMESSA Blu, a 1,0 km, Via Finta 1.',
      'Mappe: https://mappe.test/50 · https://mappe.test/1250 · https://mappe.test/1000',
      'Avviso inventato.',
      'Dati: Google Maps',
    ].join('\n'));
  });

  it.each([
    ['Parlamento Parcheggio', 'Parlamento Parcheggio'],
    ['Parcheggi Termini', 'Parcheggi Termini'],
    ['Parking Via Giulia', 'Parking Via Giulia'],
    ['Garage Navona', 'Garage Navona'],
    ['Autorimessa Ludovisi', 'Autorimessa Ludovisi'],
    ['Saba Piazza Cavour', 'Parcheggio Saba Piazza Cavour'],
    ['Parkingsharing Roma', 'Parcheggio Parkingsharing Roma'],
  ])('il nome %s diventa %s', (nome, atteso) => {
    const testo = formattaParcheggi({ parcheggi: [p(nome, 50)], avvisi: [], attribuzione: '' });
    expect(testo.split(', a ')[0]).toBe(atteso);
  });

  it('nessun parcheggio', () => {
    expect(formattaParcheggi({ parcheggi: [], avvisi: [], attribuzione: 'Dati: Google Maps' }))
      .toBe('Nessun parcheggio trovato qui vicino.\nDati: Google Maps');
  });

  it('dopo un avviso di guasto non dice che non ci sono parcheggi', () => {
    expect(formattaParcheggi({ parcheggi: [], avvisi: ['Guasto inventato.'], attribuzione: '' }))
      .toBe('Guasto inventato.');
  });
});
