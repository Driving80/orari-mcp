import { describe, expect, it } from 'vitest';
import { calcolaGiro } from '../../src/auto/calcolo-giro';
import type { Luogo } from '../../src/tipi';
import type {
  CercaGiro, EsitoGiro, Leg, OpzioniCalcolo, OpzioniGiro, Tappa,
} from '../../src/auto/tipi';

const leg = (durata_min: number): Leg => ({ durata_min, durata_statica_min: durata_min, distanza_km: 0 });

const luogo = (nome: string): Luogo => nome;

const okGiro = (legs: Leg[], ordine: number[], avvisi_google: string[] = []): EsitoGiro => ({
  ok: true, ordine, legs, descrizione: 'via A1', etichette: ['pedaggio'], avvisi_google,
});

interface Chiamata {
  origine: Luogo; intermedi: Luogo[]; destinazione: Luogo; o: OpzioniGiro;
}

function fintoCerca(risposte: Array<EsitoGiro | ((o: OpzioniGiro) => EsitoGiro)>): {
  cerca: CercaGiro; chiamate: Chiamata[];
} {
  const chiamate: Chiamata[] = [];
  const cerca: CercaGiro = async (origine, intermedi, destinazione, o) => {
    chiamate.push({ origine, intermedi, destinazione, o });
    const r = risposte[chiamate.length - 1];
    return typeof r === 'function' ? r(o) : r;
  };
  return { cerca, chiamate };
}

const tappe = (soste: number[]): Tappa[] =>
  ['A', 'B', 'C'].slice(0, soste.length).map((nome, i) => ({ luogo: luogo(nome), sosta_min: soste[i] }));

const base = (ordine: OpzioniCalcolo['ordine'] = 'fisso', extra: Partial<OpzioniCalcolo> = {}): OpzioniCalcolo => ({
  partenzaMs: Date.parse('2026-12-18T08:00:00+01:00'),
  adessoMs: Date.parse('2026-12-18T08:00:00+01:00'),
  offset: '+01:00',
  evita: [],
  ordine,
  ...extra,
});

describe('calcolaGiro', () => {
  it('senza soste: una sola chiamata', async () => {
    const { cerca, chiamate } = fintoCerca([okGiro([leg(10), leg(7)], [0])]);
    const esito = await calcolaGiro(luogo('O'), tappe([0]), luogo('V'), base(), cerca);
    expect(chiamate).toHaveLength(1);
    expect(chiamate[0]).toEqual({
      origine: 'O', intermedi: ['A'], destinazione: 'V',
      o: { partenzaIso: undefined, evita: [], ottimizza: false },
    });
    expect(esito).toEqual({
      ok: true,
      giro: {
        ordine: [0], legs: [leg(10), leg(7)], ripieghi: [],
        descrizione: 'via A1', etichette: ['pedaggio'], avvisi_google: [], avvisi_chiamate: [[]], chiamate: 1,
      },
    });
  });

  it('tratto dopo la sosta ricalcolato alla ripartenza', async () => {
    const { cerca, chiamate } = fintoCerca([
      okGiro([leg(10), leg(15), leg(7)], [0, 1], ['a']),
      okGiro([leg(20), leg(8)], [0], ['a', 'b']),
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(chiamate).toHaveLength(2);
    expect(chiamate[1]).toEqual({
      origine: 'A', intermedi: ['B'], destinazione: 'V',
      o: { partenzaIso: '2026-12-18T09:10:00+01:00', evita: [], ottimizza: false },
    });
    expect(esito).toEqual({
      ok: true,
      giro: {
        ordine: [0, 1], legs: [leg(10), leg(20), leg(8)], ripieghi: [],
        descrizione: 'via A1', etichette: ['pedaggio'], avvisi_google: ['a', 'b'], avvisi_chiamate: [['a'], ['a', 'b']], chiamate: 2,
      },
    });
  });

  it('partenza futura: partenzaIso con offset; passata: assente', async () => {
    const futuro = base('fisso', {
      partenzaMs: Date.parse('2026-12-18T09:00:00+01:00'),
      adessoMs: Date.parse('2026-12-18T08:00:00+01:00'),
    });
    const { cerca, chiamate } = fintoCerca([okGiro([leg(10)], [0])]);
    await calcolaGiro(luogo('O'), tappe([0]), luogo('V'), futuro, cerca);
    expect(chiamate[0].o.partenzaIso).toBe('2026-12-18T09:00:00+01:00');
  });

  it('ordineFisso: tappe riordinate e mai ottimizzate', async () => {
    const { cerca, chiamate } = fintoCerca([okGiro([leg(5), leg(6), leg(7)], [0, 1])]);
    const esito = await calcolaGiro(luogo('O'), tappe([0, 0]), luogo('V'),
      base('migliore', { ordineFisso: [1, 0] }), cerca);
    expect(chiamate).toHaveLength(1);
    expect(chiamate[0].intermedi).toEqual(['B', 'A']);
    expect(chiamate[0].o.ottimizza).toBe(false);
    expect(esito.ok && esito.giro.ordine).toEqual([1, 0]);
  });

  it('ordine migliore: usa la permutazione di Google e segue le soste', async () => {
    const { cerca, chiamate } = fintoCerca([
      okGiro([leg(1), leg(2), leg(3), leg(4)], [2, 0, 1]),
      okGiro([leg(5), leg(6), leg(7)], [0]),
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([0, 0, 60]), luogo('V'), base('migliore'), cerca);
    expect(chiamate[0].o.ottimizza).toBe(true);
    // ordine visitato: C (sosta 60), A (0), B (0); il tratto dopo C parte da C dopo 60 min
    expect(chiamate[1].origine).toBe('C');
    expect(chiamate[1].intermedi).toEqual(['A', 'B']);
    expect(chiamate[1].o.partenzaIso).toBe('2026-12-18T09:01:00+01:00');
    expect(esito.ok && esito.giro.ordine).toEqual([2, 0, 1]);
    expect(esito.ok && esito.giro.legs).toEqual([leg(1), leg(5), leg(6), leg(7)]);
  });

  it('tratto dopo la sosta in errore: leg del passo 1 tenuti e ripiego', async () => {
    const { cerca } = fintoCerca([
      okGiro([leg(10), leg(15), leg(7)], [0, 1], ['a']),
      { ok: false, motivo: 'server', dettaglio: 'boom' },
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(esito).toEqual({
      ok: true,
      giro: {
        ordine: [0, 1], legs: [leg(10), leg(15), leg(7)], ripieghi: [1],
        descrizione: 'via A1', etichette: ['pedaggio'], avvisi_google: ['a'], avvisi_chiamate: [['a']], chiamate: 2,
      },
    });
  });

  it('tratto dopo la sosta con numero di leg sbagliato: ripiego', async () => {
    const { cerca } = fintoCerca([
      okGiro([leg(10), leg(15), leg(7)], [0, 1]),
      okGiro([leg(20)], [0]),
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(esito.ok && esito.giro.legs).toEqual([leg(10), leg(15), leg(7)]);
    expect(esito.ok && esito.giro.ripieghi).toEqual([1]);
  });

  it('avvisi per chiamata: passo 1 e tratto riuscito separati', async () => {
    const { cerca } = fintoCerca([
      okGiro([leg(10), leg(15), leg(7)], [0, 1], ['P']),
      okGiro([leg(20), leg(8)], [0], ['Q']),
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(esito.ok && esito.giro.avvisi_chiamate).toEqual([['P'], ['Q']]);
    expect(esito.ok && esito.giro.avvisi_google).toEqual(['P', 'Q']);
  });

  it('avvisi per chiamata: tratto in errore non aggiunge nulla', async () => {
    const { cerca } = fintoCerca([
      okGiro([leg(10), leg(15), leg(7)], [0, 1], ['P']),
      { ok: false, motivo: 'server', dettaglio: 'boom' },
    ]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(esito.ok && esito.giro.avvisi_chiamate).toEqual([['P']]);
  });

  it('partenza nello stesso minuto ma gia troncata nel passato: partenzaIso assente', async () => {
    const { cerca, chiamate } = fintoCerca([okGiro([leg(10)], [0])]);
    await calcolaGiro(luogo('O'), tappe([0]), luogo('V'), base('fisso', {
      adessoMs: Date.parse('2026-12-18T07:00:30Z'),
      partenzaMs: Date.parse('2026-12-18T07:00:45Z'),
    }), cerca);
    expect(chiamate[0].o.partenzaIso).toBeUndefined();
  });

  it('partenza nel futuro dopo il troncamento: partenzaIso con offset', async () => {
    const { cerca, chiamate } = fintoCerca([okGiro([leg(10)], [0])]);
    await calcolaGiro(luogo('O'), tappe([0]), luogo('V'), base('fisso', {
      adessoMs: Date.parse('2026-12-18T07:00:30Z'),
      partenzaMs: Date.parse('2026-12-18T07:05:45Z'),
    }), cerca);
    expect(chiamate[0].o.partenzaIso).toBe('2026-12-18T08:05:00+01:00');
  });

  it('passo 1 in errore: esito non buono, una sola chiamata', async () => {
    const errore: EsitoGiro = { ok: false, motivo: 'quota', dettaglio: 'tetto' };
    const { cerca, chiamate } = fintoCerca([errore]);
    const esito = await calcolaGiro(luogo('O'), tappe([60, 0]), luogo('V'), base(), cerca);
    expect(chiamate).toHaveLength(1);
    expect(esito).toEqual(errore);
  });

  it.each<[number[]]>([[[0, 0, 2]], [[0, 2]], [[2, 0, 1, 0]]])('ordine Google non valido %j: esito server', async (ordine) => {
    const { cerca, chiamate } = fintoCerca([okGiro([leg(1), leg(2), leg(3), leg(4)], ordine)]);
    const esito = await calcolaGiro(luogo('O'), tappe([0, 0, 0]), luogo('V'), base('migliore'), cerca);
    expect(chiamate).toHaveLength(1);
    expect(esito).toEqual({
      ok: false, motivo: 'server', dettaglio: 'Google Routes: ordine delle tappe non valido',
    });
  });
});
