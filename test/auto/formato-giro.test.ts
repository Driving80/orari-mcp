import { describe, expect, it } from 'vitest';
import { formattaGiro, linkMapsGiro, nomeTappa } from '../../src/auto/formato-giro';
import type { PercorsoAuto, RispostaAuto, TappaRisposta } from '../../src/auto/tipi';

const percorso = (p: Partial<PercorsoAuto> = {}): PercorsoAuto => ({
  durata_min: 18, durata_statica_min: 18, ritardo_min: 0, distanza_km: 20, descrizione: '',
  etichette: [], avvisi_google: [], pedaggio: null, ...p,
});

const tappa = (p: Partial<TappaRisposta> & Pick<TappaRisposta, 'nome'>): TappaRisposta => ({
  indice_chiesto: 1, arrivo_iso: '2026-12-17T08:05:00+01:00', sosta_min: 0,
  ripartenza_iso: '2026-12-17T08:05:00+01:00', guida_min: 9, distanza_km: 10, ...p,
});

const risposta = (p: Partial<Omit<RispostaAuto, 'testo'>> = {}): Omit<RispostaAuto, 'testo'> => ({
  percorsi: [percorso()], partenze: [], partenza_per_arrivo: null, avvisi: [],
  pedaggi_controllati: true, orario_futuro: false, link_maps: 'https://esempio.test/giro',
  attribuzione: 'Dati: Google Maps', ...p,
});

const righe = (p: Partial<Omit<RispostaAuto, 'testo'>> = {}) => formattaGiro(risposta(p), 'Vaticano').split('\n');
const coda = ['Percorso: https://esempio.test/giro', 'Dati: Google Maps'];

describe('nomeTappa', () => {
  it('testo fino alla prima virgola, spazi tolti', () => {
    expect(nomeTappa('Colosseo, Roma', 1)).toBe('Colosseo');
    expect(nomeTappa('  Colosseo , Roma, Italia ', 2)).toBe('Colosseo');
    expect(nomeTappa('Vaticano', 1)).toBe('Vaticano');
  });
  it('coordinate', () => {
    expect(nomeTappa({ lat: 41.89, lon: 12.49 }, 3)).toBe('la tappa 3');
  });
});

describe('linkMapsGiro', () => {
  it('coordinate, virgole nei nomi ed evita', () => {
    expect(linkMapsGiro(
      { lat: 41.9, lon: 12.5 },
      ['Colosseo, Roma', { lat: 41.8, lon: 12.6 }],
      'Vaticano, Città del Vaticano',
      ['pedaggi', 'autostrade'],
    )).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=41.9,12.5'
      + '&destination=Vaticano%2C%20Citt%C3%A0%20del%20Vaticano'
      + '&waypoints=Colosseo%2C%20Roma%7C41.8,12.6&travelmode=driving&avoid=tolls,highways');
  });
  it('senza evita nessun &avoid', () => {
    expect(linkMapsGiro('Roma', ['Tivoli'], 'Vaticano', []))
      .toBe('https://www.google.com/maps/dir/?api=1&origin=Roma&destination=Vaticano&waypoints=Tivoli&travelmode=driving');
  });
});

describe('formattaGiro', () => {
  it('esempio esatto', () => {
    const r = risposta({
      tappe: [
        tappa({ nome: 'B', arrivo_iso: '2026-12-17T08:05:00+01:00', sosta_min: 30, ripartenza_iso: '2026-12-17T08:35:00+01:00' }),
        tappa({ nome: 'A', arrivo_iso: '2026-12-17T08:41:00+01:00', sosta_min: 0, ripartenza_iso: '2026-12-17T08:41:00+01:00' }),
      ],
      guida_min: 18, soste_min: 30, arrivo_finale_iso: '2026-12-17T08:48:00+01:00', ordine_migliore: true,
    });
    expect(formattaGiro(r, 'Vaticano')).toBe(
      'Due tappe, ordine migliore: B, A. In auto 18 minuti col traffico previsto, più 30 minuti di sosta.\n'
      + 'Arrivi: B alle 08:05, riparti alle 08:35; A alle 08:41; Vaticano alle 08:48.\n'
      + 'Percorso: https://esempio.test/giro\n'
      + 'Dati: Google Maps');
  });

  it('una tappa', () => {
    const r = risposta({
      tappe: [tappa({ nome: 'Colosseo', arrivo_iso: '2026-12-17T08:10:00+01:00' })],
      guida_min: 10, soste_min: 0, arrivo_finale_iso: '2026-12-17T08:20:00+01:00',
    });
    expect(righe({
      tappe: r.tappe, guida_min: r.guida_min, soste_min: r.soste_min, arrivo_finale_iso: r.arrivo_finale_iso,
    })[0]).toBe('Una tappa. In auto 10 minuti col traffico previsto.');
  });

  it('nove tappe', () => {
    const tappe = Array.from({ length: 9 }, (_, i) => tappa({
      nome: `T${i + 1}`, indice_chiesto: i + 1,
      arrivo_iso: `2026-12-17T08:${String(10 + i).padStart(2, '0')}:00+01:00`,
    }));
    expect(righe({
      tappe, guida_min: 50, soste_min: 0, arrivo_finale_iso: '2026-12-17T09:00:00+01:00',
    })[0]).toBe('Nove tappe. In auto 50 minuti col traffico previsto.');
  });

  it('ordine già migliore', () => {
    const r = righe({
      tappe: [tappa({ nome: 'A' })], guida_min: 18, soste_min: 0,
      arrivo_finale_iso: '2026-12-17T08:20:00+01:00', ordine_migliore: false,
    });
    expect(r[0]).toBe("Una tappa: l'ordine che hai detto è già il migliore. In auto 18 minuti col traffico previsto.");
  });

  it('partenza futura', () => {
    const r = righe({
      tappe: [tappa({ nome: 'A' })], guida_min: 18, soste_min: 0,
      arrivo_finale_iso: '2026-12-17T08:20:00+01:00',
      orario_futuro: true, partenza_iso: '2026-12-17T18:00:00+01:00',
    });
    expect(r[0]).toBe('Una tappa. Partendo alle 18:00, in auto 18 minuti col traffico previsto.');
  });

  it('arrivo entro e subito con riga ordine', () => {
    const a = {
      arrivo_iso: '2026-12-17T18:00:00+01:00', partenza_iso: '2026-12-17T17:15:00+01:00',
      durata_min: 45, subito: false,
    };
    const base = {
      tappe: [
        tappa({ nome: 'B', arrivo_iso: '2026-12-17T17:20:00+01:00', sosta_min: 30, ripartenza_iso: '2026-12-17T17:50:00+01:00' }),
        tappa({ nome: 'A', arrivo_iso: '2026-12-17T17:55:00+01:00' }),
      ],
      guida_min: 18, soste_min: 30, arrivo_finale_iso: '2026-12-17T18:00:00+01:00',
    };
    const entro = righe({ ...base, partenza_per_arrivo: a, ordine_migliore: true });
    expect(entro.slice(0, 2)).toEqual([
      'Per arrivare alle 18:00 parti entro le 17:15: in auto 18 minuti col traffico previsto, più 30 minuti di sosta.',
      'Ordine migliore: B, A.',
    ]);
    const subito = righe({ ...base, partenza_per_arrivo: { ...a, subito: true }, ordine_migliore: false });
    expect(subito.slice(0, 2)).toEqual([
      'Per arrivare alle 18:00 devi partire subito: in auto 18 minuti col traffico previsto, più 30 minuti di sosta.',
      "L'ordine che hai detto è già il migliore.",
    ]);
  });

  it('più soste dice di soste', () => {
    const r = righe({
      tappe: [
        tappa({ nome: 'A', sosta_min: 10, ripartenza_iso: '2026-12-17T08:15:00+01:00' }),
        tappa({ nome: 'B', arrivo_iso: '2026-12-17T08:20:00+01:00', sosta_min: 20, ripartenza_iso: '2026-12-17T08:40:00+01:00' }),
      ],
      guida_min: 18, soste_min: 30, arrivo_finale_iso: '2026-12-17T08:48:00+01:00',
    });
    expect(r[0]).toBe('Due tappe. In auto 18 minuti col traffico previsto, più 30 minuti di soste.');
    expect(r[1]).toBe('Arrivi: A alle 08:05, riparti alle 08:15; B alle 08:20, riparti alle 08:40; Vaticano alle 08:48.');
  });

  it('pedaggio e avvisi', () => {
    const r = righe({
      tappe: [tappa({ nome: 'A' })], guida_min: 18, soste_min: 0,
      arrivo_finale_iso: '2026-12-17T08:20:00+01:00',
      avvisi: ['Attenzione ZTL.', 'Una deviazione.'],
      percorsi: [percorso({ pedaggio: { presente: true } })],
    });
    expect(r).toEqual([
      'Una tappa. In auto 18 minuti col traffico previsto.',
      'Arrivi: A alle 08:05; Vaticano alle 08:20.',
      'Attenzione ZTL.',
      'Una deviazione.',
      "C'è un pedaggio.",
      ...coda,
    ]);
  });
});
