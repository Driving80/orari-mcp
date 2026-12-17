import { describe, expect, it } from 'vitest';
import { attribuzioneAuto, durataParlata, formattaAuto, linkMapsAuto } from '../../src/auto/formato';
import type { PercorsoAuto, RispostaAuto } from '../../src/auto/tipi';

const percorso = (p: Partial<PercorsoAuto> = {}): PercorsoAuto => ({
  durata_min: 38, durata_statica_min: 38, ritardo_min: 0, distanza_km: 30, descrizione: 'A1',
  etichette: [], avvisi_google: [], pedaggio: null, ...p,
});
const risposta = (p: Partial<RispostaAuto> = {}): Omit<RispostaAuto, 'testo'> => ({
  percorsi: [percorso()], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: true,
  orario_futuro: false, link_maps: 'https://esempio.test/l', attribuzione: 'Dati: Google Maps', ...p,
});
const righe = (p: Partial<RispostaAuto> = {}) => formattaAuto(risposta(p)).split('\n');
const coda = ['Percorso: https://esempio.test/l', 'Dati: Google Maps'];
const pedaggio = { presente: true };
const libero = { presente: false };

describe('durataParlata', () => {
  it('dice minuti e ore', () => {
    expect([1, 38, 60, 80, 120, 125].map(durataParlata)).toEqual(
      ['1 minuto', '38 minuti', "un'ora", "un'ora e 20 minuti", '2 ore', '2 ore e 5 minuti']);
  });
});

describe('formattaAuto', () => {
  it('un solo percorso', () => {
    expect(righe()).toEqual(['Ci vogliono 38 minuti passando da A1, col traffico di ora.', ...coda]);
    expect(righe({ percorsi: [percorso({ descrizione: '' })] })[0]).toBe('Ci vogliono 38 minuti, col traffico di ora.');
  });
  it('ritardo sotto soglia e alla soglia', () => {
    expect(righe({ percorsi: [percorso({ ritardo_min: 2 })] }).join()).not.toContain('Il traffico aggiunge');
    expect(righe({ percorsi: [percorso({ ritardo_min: 3 })] })[1]).toBe('Il traffico aggiunge 3 minuti.');
  });
  it('previsto', () => {
    expect(righe({ orario_futuro: true, partenza_iso: '2026-12-14T18:00:00+01:00' })[0])
      .toBe('Partendo alle 18:00 ci vogliono 38 minuti passando da A1, col traffico previsto: arrivi verso le 18:38.');
  });
  it('avvisi così come sono, dopo il ritardo e prima del pedaggio', () => {
    expect(righe({ avvisi: ['Attenzione ZTL.'], percorsi: [percorso({ ritardo_min: 5, pedaggio })] }).slice(1, 4))
      .toEqual(['Il traffico aggiunge 5 minuti.', 'Attenzione ZTL.', "C'è un pedaggio."]);
  });
  it('pedaggio senza prezzo e con prezzo', () => {
    expect(righe({ percorsi: [percorso({ pedaggio })] })[1]).toBe("C'è un pedaggio.");
    const caro = { presente: true, prezzo: { importo: 3.5, valuta: 'EUR' } };
    expect(righe({ percorsi: [percorso({ pedaggio: caro })] })[1]).toBe("C'è un pedaggio: circa 3,50 EUR.");
  });
  const seconda = (p: PercorsoAuto, q: PercorsoAuto) => righe({ percorsi: [p, q] }).at(-3);
  it('alternativa con pedaggio', () => {
    expect(seconda(percorso({ pedaggio: libero }), percorso({ durata_min: 40, descrizione: 'A4', pedaggio })))
      .toBe('Passando da A4 sono 2 minuti in più, con pedaggio.');
  });
  it('alternativa senza pedaggio, più corta o uguale', () => {
    const p = percorso({ pedaggio });
    expect(seconda(p, percorso({ durata_min: 33, descrizione: '', pedaggio: libero })))
      .toBe("Da un'altra strada sono 5 minuti in meno, senza pedaggio.");
    expect(seconda(p, percorso({ descrizione: 'SS9', pedaggio: libero })))
      .toBe('Passando da SS9 ci vuole lo stesso tempo, senza pedaggio.');
  });
  it('alternativa senza differenze da dire', () => {
    expect(righe({ percorsi: [percorso(), percorso({ durata_min: 33, pedaggio })] })).toHaveLength(3);
  });
  it('partenza migliore', () => {
    const partenze = [
      { tra_min: 30, durata_min: 30, risparmio_min: 8 },
      { tra_min: 90, durata_min: 26, risparmio_min: 12 },
    ];
    expect(righe({ partenze })[1]).toBe("Se parti fra un'ora e mezza ci metti 26 minuti invece di 38 minuti.");
    for (const [tra_min, fra] of [[30, "mezz'ora"], [60, "un'ora"], [120, '2 ore']] as const) {
      expect(righe({ partenze: [{ tra_min, durata_min: 28, risparmio_min: 10 }] })[1])
        .toBe(`Se parti fra ${fra} ci metti 28 minuti invece di 38 minuti.`);
    }
    expect(righe({ partenze: partenze.slice(0, 1) })[1]).toBe('Partire più tardi non fa risparmiare tempo.');
  });
  it('arrivo e subito', () => {
    const a = {
      arrivo_iso: '2026-12-14T18:00:00+01:00', partenza_iso: '2026-12-14T17:15:00+01:00', durata_min: 45, subito: false,
    };
    expect(righe({ partenza_per_arrivo: a })[0])
      .toBe('Per arrivare alle 18:00 parti entro le 17:15: col traffico previsto ci vogliono 45 minuti passando da A1.');
    expect(righe({ partenza_per_arrivo: { ...a, subito: true } })[0])
      .toBe('Per arrivare alle 18:00 devi partire subito: ci vogliono 45 minuti passando da A1, col traffico di ora.');
  });
  it('accordo del verbo con la durata', () => {
    const prima = (durata_min: number) => righe({ percorsi: [percorso({ durata_min })] })[0];
    expect(prima(1)).toMatch(/^Ci vuole 1 minuto/);
    expect(prima(60)).toMatch(/^Ci vuole un'ora/);
    expect(prima(80)).toMatch(/^Ci vuole un'ora e 20 minuti/);
    expect(prima(38)).toMatch(/^Ci vogliono 38 minuti/);
    expect(prima(125)).toMatch(/^Ci vogliono 2 ore e 5 minuti/);
    const alt = (durata_min: number) => righe({ percorsi: [percorso(), percorso({ durata_min, distanza_km: 35 })] }).at(-3);
    expect(alt(39)).toContain('è 1 minuto in più');
    expect(alt(41)).toContain('sono 3 minuti in più');
    const corta = righe({ percorsi: [percorso({ pedaggio }), percorso({ durata_min: 37, pedaggio: libero })] }).at(-3);
    expect(corta).toContain('è 1 minuto in meno');
    const subito = {
      arrivo_iso: '2026-12-14T18:00:00+01:00', partenza_iso: '2026-12-14T17:00:00+01:00', durata_min: 60, subito: true,
    };
    expect(righe({ partenza_per_arrivo: subito })[0]).toContain("devi partire subito: ci vuole un'ora passando da A1, col traffico di ora.");
  });
  it('nessun percorso con e senza avvisi', () => {
    expect(righe({ percorsi: [] })).toEqual(['Nessun percorso in auto trovato.', ...coda]);
    expect(righe({ percorsi: [], avvisi: ['Servizio non disponibile.'] })).toEqual(['Servizio non disponibile.', ...coda]);
  });
});

describe('link e attribuzione', () => {
  const o = { lat: 45, lon: 9 };
  const base = 'https://www.google.com/maps/dir/?api=1&origin=45,9&destination=Piazza%20Finta&travelmode=driving';
  it('link', () => {
    expect(linkMapsAuto(o, 'Piazza Finta', [])).toBe(base);
    expect(linkMapsAuto(o, 'Piazza Finta', ['pedaggi', 'traghetti'])).toBe(`${base}&avoid=tolls,ferries`);
    expect(linkMapsAuto(o, 'Piazza Finta', ['autostrade'])).toBe(`${base}&avoid=highways`);
  });
  it('attribuzione', () => {
    expect(attribuzioneAuto(false)).toBe('Dati: Google Maps');
    expect(attribuzioneAuto(true)).toBe('Dati: Google Maps · ZTL: © OpenStreetMap');
  });
});
