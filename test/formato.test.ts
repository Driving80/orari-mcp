import { describe, expect, it } from 'vitest';
import { attribuzione, formatta, linkMaps } from '../src/formato';
import type { Itinerario, RispostaOrari, TrattoMezzo } from '../src/tipi';

const mezzo = (p: Partial<TrattoMezzo> = {}): TrattoMezzo => ({
  tipo: 'mezzo', veicolo: 'metro', linea: 'M1', direzione: 'Mexikói út',
  sale_a: 'Bajcsy-Zsilinszky út', ora_partenza: '14:32', partenza_iso: '2026-12-14T14:32:00+01:00',
  scende_a: 'Széchenyi fürdő', ora_arrivo: '14:44', arrivo_iso: '2026-12-14T14:44:00+01:00',
  fermate: 6, tempo_reale: false, ...p,
});
const itinerario = (arrivo: string, ...tratti: Itinerario['tratti']): Itinerario => ({
  partenza: '14:32', arrivo, partenza_iso: '', arrivo_iso: '',
  durata_min: 12, cambi: 0, piedi_m: 0, tratti,
});
const bus = mezzo({ veicolo: 'bus', linea: '72', ora_partenza: '14:35' });
const link = 'https://www.google.com/maps/dir/?api=1&origin=47.5045,19.054&destination=Sz%C3%A9chenyi%20f%C3%BCrd%C5%91%2C%20Budapest&travelmode=transit';
const risposta = (p: Partial<RispostaOrari> = {}): Omit<RispostaOrari, 'testo'> => ({
  fonte: 'google', tempo_reale: 'no', fuso: 'Europe/Budapest',
  destinazione: { nome: 'Széchenyi fürdő, Budapest' },
  itinerari: [itinerario('14:44', mezzo())],
  link_maps: link, attribuzione: 'Dati: Google Maps', avvisi: [], ...p,
});

describe('formatta', () => {
  it('un mezzo', () => {
    const r = risposta({ itinerari: [
      itinerario('14:44', { tipo: 'piedi', metri: 100, minuti: 2 }, mezzo({ frequenza_min: 5 })),
      itinerario('14:51', bus),
    ] });
    expect(formatta(r)).toBe([
      'Metro M1 da Bajcsy-Zsilinszky út, direzione Mexikói út: parte alle 14:32, scendi a Széchenyi fürdő alle 14:44. Poi ogni 5 minuti.',
      'Alternative: bus 72 alle 14:35 (arrivo 14:51)',
      'Verso: Széchenyi fürdő, Budapest',
      'Percorso: ' + link,
      'Dati: Google Maps',
    ].join('\n'));
  });

  it('più mezzi', () => {
    const tram = mezzo({ veicolo: 'tram', linea: '4', direzione: 'Nord', sale_a: 'Oktogon', ora_partenza: '14:50', tempo_reale: true });
    const cambio = itinerario('15:05', mezzo({ frequenza_min: 5 }), { tipo: 'piedi', metri: 50, minuti: 1 }, tram);
    const righe = formatta(risposta({ itinerari: [cambio, cambio, itinerario('14:51', bus)] })).split('\n');
    expect(righe[0]).toBe('Metro M1 da Bajcsy-Zsilinszky út, direzione Mexikói út: parte alle 14:32; a Oktogon prendi tram 4 direzione Nord alle 14:50; arrivi alle 15:05.');
    expect(righe[1]).toBe('Alternative: metro M1 + tram 4 alle 14:32 (arrivo 15:05); bus 72 alle 14:35 (arrivo 14:51)');
  });

  it('tempo reale', () => {
    const uno = formatta(risposta({ itinerari: [itinerario('14:44', mezzo({ tempo_reale: true }))] }));
    expect(uno.split('\n')[0]).toContain('parte alle 14:32 (in tempo reale), scendi a');
    const due = formatta(risposta({ itinerari: [itinerario('15:05', mezzo({ tempo_reale: true }), bus)] }));
    expect(due.split('\n')[0]).toContain('parte alle 14:32 (in tempo reale); a ');
  });

  it('nessun itinerario', () => {
    expect(formatta(risposta({ itinerari: [] }))).toBe(
      'Nessun mezzo trovato verso Széchenyi fürdő, Budapest.\nPercorso: ' + link + '\nDati: Google Maps');
    expect(formatta(risposta({ itinerari: [], destinazione: null, attribuzione: '' }))).toBe(
      'Nessun mezzo trovato verso la destinazione.\nPercorso: ' + link);
  });

  it('avviso senza itinerari', () => {
    const testo = formatta(risposta({ itinerari: [], avvisi: ['Servizio orari al limite per oggi'] }));
    expect(testo.split('\n')[0]).toBe('Servizio orari al limite per oggi');
    expect(testo).not.toContain('Nessun mezzo trovato');
    expect(testo).toContain('Percorso: ');
  });

  it('avviso in testa', () => {
    const righe = formatta(risposta({ avvisi: ['Primo.', 'Secondo.'] })).split('\n');
    expect(righe.slice(0, 2)).toEqual(['Primo.', 'Secondo.']);
    expect(righe[2]).toMatch(/^Metro M1 /);
  });
});

describe('link e fonte', () => {
  it('link con coordinate e con testo', () => {
    expect(linkMaps({ lat: 47.5045, lon: 19.054 }, 'Széchenyi fürdő, Budapest')).toBe(link);
  });

  it('attribuzione', () => {
    expect(attribuzione('google')).toBe('Dati: Google Maps');
    expect(attribuzione('transitous')).toBe('Dati: Transitous, transitous.org/sources');
    expect(attribuzione(null)).toBe('');
  });
});
