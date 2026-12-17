import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formattaAuto } from '../../src/auto/formato';
import { cercaPercorsoAuto } from '../../src/auto/regia';
import type { Fascia, PercorsoAuto, RichiestaAuto, RispostaAuto } from '../../src/auto/tipi';
import type { Fetch } from '../../src/tipi';

const libero = { presente: false };
const pedaggio = { presente: true };

const percorso = (p: Partial<PercorsoAuto> = {}): PercorsoAuto => ({
  durata_min: 24, durata_statica_min: 15, ritardo_min: 9, distanza_km: 20.6, descrizione: 'A91',
  etichette: [], avvisi_google: [], pedaggio: libero, ...p,
});
const risposta = (p: Partial<RispostaAuto> = {}): Omit<RispostaAuto, 'testo'> => ({
  percorsi: [percorso()], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: true,
  orario_futuro: false, link_maps: 'https://esempio.test/l', attribuzione: 'Dati: Google Maps', ...p,
});
const righe = (p: Partial<RispostaAuto> = {}) => formattaAuto(risposta(p)).split('\n');
const coda = ['Percorso: https://esempio.test/l', 'Dati: Google Maps'];

describe('formattaAuto: alternativa solo se strada diversa', () => {
  const alternativa = (q: Partial<PercorsoAuto>) => righe({ percorsi: [percorso(), percorso(q)] });

  it('stessa strada e stessa distanza: nessuna alternativa', () => {
    const r = alternativa({ durata_min: 26, distanza_km: 20.6, descrizione: 'V.le Isacco Newton e A91' });
    expect(r).toEqual([
      'Ci vogliono 24 minuti passando da A91, col traffico di ora.',
      'Il traffico aggiunge 9 minuti.',
      ...coda,
    ]);
  });

  it('strada diversa per distanza: alternativa detta', () => {
    const r = alternativa({ durata_min: 30, distanza_km: 32.9, descrizione: 'V. Aurelia e A91' });
    expect(r.slice(0, 3)).toEqual([
      'Ci vogliono 24 minuti passando da A91, col traffico di ora.',
      'Il traffico aggiunge 9 minuti.',
      'Passando da V. Aurelia e A91 sono 6 minuti in più.',
    ]);
  });

  it('stessa distanza ma cambia il pedaggio: alternativa detta', () => {
    const r = alternativa({ durata_min: 26, distanza_km: 20.6, descrizione: 'V.le Isacco Newton e A91', pedaggio });
    expect(r.slice(0, 3)).toEqual([
      'Ci vogliono 24 minuti passando da A91, col traffico di ora.',
      'Il traffico aggiunge 9 minuti.',
      'Passando da V.le Isacco Newton e A91 sono 2 minuti in più, con pedaggio.',
    ]);
  });
});

describe('formattaAuto: arrivo entro', () => {
  it('non subito: prima riga con traffico previsto, solo avvisi e pedaggio', () => {
    const a = {
      arrivo_iso: '2026-12-18T08:30:00+01:00', partenza_iso: '2026-12-18T08:15:00+01:00',
      durata_min: 15, subito: false,
    };
    expect(righe({ partenza_per_arrivo: a })).toEqual([
      'Per arrivare alle 08:30 parti entro le 08:15: col traffico previsto ci vogliono 15 minuti passando da A91.',
      ...coda,
    ]);
  });

  it('non subito: avvisi e pedaggio restano', () => {
    const a = {
      arrivo_iso: '2026-12-18T08:30:00+01:00', partenza_iso: '2026-12-18T08:15:00+01:00',
      durata_min: 15, subito: false,
    };
    expect(righe({
      percorsi: [percorso({ pedaggio })], partenza_per_arrivo: a, avvisi: ['Attenzione ZTL.'],
    })).toEqual([
      'Per arrivare alle 08:30 parti entro le 08:15: col traffico previsto ci vogliono 15 minuti passando da A91.',
      'Attenzione ZTL.',
      "C'è un pedaggio.",
      ...coda,
    ]);
  });

  it('subito: prima riga e righe di oggi', () => {
    const a = {
      arrivo_iso: '2026-12-18T08:30:00+01:00', partenza_iso: '2026-12-18T08:00:00+01:00',
      durata_min: 24, subito: true,
    };
    expect(righe({ partenza_per_arrivo: a })).toEqual([
      'Per arrivare alle 08:30 devi partire subito: ci vogliono 24 minuti passando da A91, col traffico di ora.',
      'Il traffico aggiunge 9 minuti.',
      ...coda,
    ]);
  });
});

describe('formattaAuto: partenza futura', () => {
  it('partenza con ritardo zero', () => {
    const p = percorso({ durata_min: 15, ritardo_min: 0 });
    expect(righe({ percorsi: [p], orario_futuro: true, partenza_iso: '2026-12-18T08:00:00+01:00' })).toEqual([
      'Partendo alle 08:00 ci vogliono 15 minuti passando da A91, col traffico previsto: arrivi verso le 08:15.',
      ...coda,
    ]);
  });

  it('oltre la mezzanotte e ritardo previsto', () => {
    const p = percorso({ durata_min: 50, ritardo_min: 5 });
    expect(righe({ percorsi: [p], orario_futuro: true, partenza_iso: '2026-12-18T23:30:00+01:00' })).toEqual([
      'Partendo alle 23:30 ci vogliono 50 minuti passando da A91, col traffico previsto: arrivi verso le 00:20.',
      'Il traffico previsto aggiunge 5 minuti.',
      ...coda,
    ]);
  });

  it('durata di un\'ora: verbo al singolare', () => {
    const p = percorso({ durata_min: 60, ritardo_min: 0 });
    expect(righe({ percorsi: [p], orario_futuro: true, partenza_iso: '2026-12-18T08:00:00+01:00' })[0])
      .toBe("Partendo alle 08:00 ci vuole un'ora passando da A91, col traffico previsto: arrivi verso le 09:00.");
  });
});

describe('cercaPercorsoAuto: partenza_iso', () => {
  const DUOMO = { lat: 43.7731, lon: 11.256 };
  const ADESSO = () => new Date('2026-12-15T07:00:00Z');
  const env = { GOOGLE_MAPS_KEY: 'k' };
  const percorsoGoogle = () => ({
    duration: '2400s', staticDuration: '1800s', distanceMeters: 20000,
    legs: [{ endLocation: { latLng: { latitude: DUOMO.lat, longitude: DUOMO.lon } } }],
  });
  const json = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
  const fetchFn = (async () => json({ routes: [percorsoGoogle()] })) as unknown as Fetch;
  const consuma = async (_f: Fascia, _n: number) => true;
  const richiesta = (extra: Partial<RichiestaAuto> = {}): RichiestaAuto =>
    ({ origine: 'Prato', destinazione: DUOMO, evita: [], confronta_partenze: false, ...extra });

  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => { log.mockRestore(); });

  it('partenza futura: partenza_iso è quella chiesta', async () => {
    const r = await cercaPercorsoAuto(
      richiesta({ partenza: '2026-12-15T10:00:00+01:00' }), env, consuma, fetchFn, ADESSO);
    expect(r.orario_futuro).toBe(true);
    expect(r.partenza_iso).toBe('2026-12-15T10:00:00+01:00');
  });

  it('senza partenza o partenza passata: il campo manca', async () => {
    const senza = await cercaPercorsoAuto(richiesta(), env, consuma, fetchFn, ADESSO);
    expect(senza.orario_futuro).toBe(false);
    expect(senza.partenza_iso).toBeUndefined();
    expect('partenza_iso' in senza).toBe(false);
    const passata = await cercaPercorsoAuto(
      richiesta({ partenza: '2026-12-15T05:00:00+01:00' }), env, consuma, fetchFn, ADESSO);
    expect(passata.orario_futuro).toBe(false);
    expect(passata.partenza_iso).toBeUndefined();
    expect('partenza_iso' in passata).toBe(false);
  });
});
