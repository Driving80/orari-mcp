import { describe, expect, it, vi } from 'vitest';
import { formattaAuto } from '../../src/auto/formato';
import { partenzaPerArrivo } from '../../src/auto/partenze';
import type { PercorsoAuto, RispostaAuto } from '../../src/auto/tipi';

const arrivo = '2026-12-18T08:30:00+01:00';
const adesso = new Date('2026-12-17T16:00:00+01:00');

describe('partenza per arrivo con previsione mancante', () => {
  it('se la previsione manca segna la durata come di ora', async () => {
    const durataA = vi.fn(async () => null);
    const r = await partenzaPerArrivo(arrivo, 24, durataA, adesso);
    expect(r).toEqual({
      arrivo_iso: arrivo, partenza_iso: '2026-12-18T08:06:00+01:00',
      durata_min: 24, subito: false, durata_di_ora: true,
    });
  });

  it('se la previsione arriva non segna durata_di_ora', async () => {
    const durataA = vi.fn(async () => 15);
    const r = await partenzaPerArrivo(arrivo, 24, durataA, adesso);
    expect(r).toEqual({
      arrivo_iso: arrivo, partenza_iso: '2026-12-18T08:15:00+01:00',
      durata_min: 15, subito: false,
    });
    expect('durata_di_ora' in r).toBe(false);
  });
});

describe('formattaAuto con durata di ora', () => {
  const percorso: PercorsoAuto = {
    durata_min: 24, durata_statica_min: 24, ritardo_min: 0, distanza_km: 30,
    descrizione: 'A91', etichette: [], avvisi_google: [], pedaggio: null,
  };
  const base = {
    arrivo_iso: arrivo, partenza_iso: '2026-12-18T08:06:00+01:00',
    durata_min: 24, subito: false,
  };
  const risposta = (a: RispostaAuto['partenza_per_arrivo']): Omit<RispostaAuto, 'testo'> => ({
    percorsi: [percorso], partenze: [], partenza_per_arrivo: a, avvisi: [],
    pedaggi_controllati: true, orario_futuro: false,
    link_maps: 'https://esempio.test/l', attribuzione: 'Dati: Google Maps',
  });

  it('dice col traffico di ora quando la durata è di ora', () => {
    const riga = formattaAuto(risposta({ ...base, durata_di_ora: true })).split('\n')[0];
    expect(riga).toBe('Per arrivare alle 08:30 parti entro le 08:06: col traffico di ora ci vogliono 24 minuti passando da A91.');
  });

  it('dice col traffico previsto quando il campo manca', () => {
    const riga = formattaAuto(risposta(base)).split('\n')[0];
    expect(riga).toBe('Per arrivare alle 08:30 parti entro le 08:06: col traffico previsto ci vogliono 24 minuti passando da A91.');
  });
});
