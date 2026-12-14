import { describe, expect, it } from 'vitest';
import { formattaParcheggi } from '../../src/parcheggi/formato';

describe('formattaParcheggi: indirizzo parlato', () => {
  it.each([
    ['Vicolo del Leonetto, 6-14 Parcheggio', 'Vicolo del Leonetto, 6-14, 00186 Roma RM, Italia', 360, 'Parcheggio in Vicolo del Leonetto 6-14, a 360 metri.'],
    ['Parking Via Giulia', 'V. Bravaria, 8, 00186 Roma RM, Italia', 600, 'Parking Via Giulia, a 600 metri, V. Bravaria 8.'],
    ['Garage Zanna Silla', 'Via delle Zoccolette, 31, 00186 Roma RM, Italia', 720, 'Garage Zanna Silla, a 720 metri, Via delle Zoccolette 31.'],
    ['Saba Piazza Cavour', 'Piazza Cavour, 00193 Roma RM, Italia', 1250, 'Parcheggio Saba Piazza Cavour, a 1,3 km, Piazza Cavour.'],
    ['PARCHEGGIO VIA GIULIA 251', 'Via Giulia, 251, 00186 Roma RM, Italia', 500, 'Parcheggio in Via Giulia 251, a 500 metri.'],
    ['Via Giulia, 251', 'Via Giulia, 251, 00186 Roma RM, Italia', 500, 'Parcheggio in Via Giulia 251, a 500 metri.'],
    ['Garage Wien Mitte', 'Landstraßer Hauptstraße 1B, 1030 Wien, Österreich', 400, 'Garage Wien Mitte, a 400 metri, Landstraßer Hauptstraße 1B.'],
    ['Garage Inventato', 'Via Finta 1, Borgo', 50, 'Garage Inventato, a 50 metri, Via Finta 1, Borgo.'],
    ['Parcheggio Navona', '00186 Roma RM, Italia', 100, 'Parcheggio Navona, a 100 metri.'],
    ['Garage X', '', 50, 'Garage X, a 50 metri.'],
  ])('%s · %s', (nome, indirizzo, distanza_m, attesa) => {
    const testo = formattaParcheggi({
      parcheggi: [{ nome, indirizzo, punto: { lat: 45, lon: 9 }, distanza_m, link_maps: 'https://mappe.test/1' }],
      avvisi: [],
      attribuzione: '',
    });
    expect(testo.split('\n')[0]).toBe(attesa);
  });
});
