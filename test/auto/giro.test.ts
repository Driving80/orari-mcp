import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaGiroAuto } from '../../src/auto/giro';
import { AVVISO_A_PAGAMENTO } from '../../src/auto/tipi';
import type {
  CalcolaGiro, EsitoCalcolo, Fascia, GiroCalcolato, Leg, OpzioniCalcolo, RichiestaAuto, Tappa,
} from '../../src/auto/tipi';
import type { Fetch } from '../../src/tipi';

const ROMA = () => new Date('2026-12-17T07:00:00Z'); // 08:00 a Roma (+01:00)
const LUGLIO = () => new Date('2026-07-01T07:00:00Z'); // 09:00 a Roma (+02:00)
const env = { GOOGLE_MAPS_KEY: 'k' };

const leg = (durata_min: number, extra: Partial<Leg> = {}): Leg => ({
  durata_min, durata_statica_min: durata_min, distanza_km: 5, ...extra,
});

const giro = (p: Partial<GiroCalcolato> = {}): GiroCalcolato => ({
  ordine: [0],
  legs: [leg(10), leg(10)],
  ripieghi: [],
  descrizione: 'Via A',
  etichette: [],
  avvisi_google: [],
  avvisi_chiamate: [[]],
  chiamate: 1,
  ...p,
});

function tetto(rimaste: Partial<Record<Fascia, number>> = {}) {
  const resto: Record<Fascia, number> = { routes_enterprise: 30, routes_pro: 150, places: 100, ...rimaste };
  const consumate: [Fascia, number][] = [];
  const consuma = async (f: Fascia, n: number) => {
    if (n > resto[f]) return false;
    resto[f] -= n;
    consumate.push([f, n]);
    return true;
  };
  return { consumate, consuma };
}

const json = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status });

function fetchFinto() {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chiamate.push({ url: String(url), init });
    if (String(url).includes('transitous')) return json([]);
    return json({ routes: [{ legs: [{ duration: '600s', staticDuration: '600s', distanceMeters: 5000 }] }] });
  }) as unknown as Fetch;
  return { chiamate, fetchFn };
}

function calcolaFinto(esiti: EsitoCalcolo[]) {
  const chiamate: {
    origine: RichiestaAuto['origine']; tappe: Tappa[]; destinazione: RichiestaAuto['destinazione'];
    o: OpzioniCalcolo; cerca: unknown;
  }[] = [];
  const calcola: CalcolaGiro = async (origine, tappe, destinazione, o, cerca) => {
    chiamate.push({ origine, tappe, destinazione, o, cerca });
    return esiti[Math.min(chiamate.length - 1, esiti.length - 1)]!;
  };
  return { chiamate, calcola };
}

const richiesta = (extra: Partial<RichiestaAuto> = {}): RichiestaAuto => ({
  origine: 'Piazza Venezia, Roma',
  destinazione: 'Vaticano',
  evita: [],
  confronta_partenze: false,
  ...extra,
});

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('cercaGiroAuto', () => {
  it('tetto: una chiamata con (1 + S) × 1 o × 2 e nessun calcolo se negato', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 60 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
    ];
    const t1 = tetto();
    const c1 = calcolaFinto([{ ok: true, giro: giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)] }) }]);
    await cercaGiroAuto(richiesta({ tappe }), env, t1.consuma, fetchFinto().fetchFn, ROMA, c1.calcola);
    expect(t1.consumate).toEqual([['routes_pro', 2]]);

    const t2 = tetto();
    const c2 = calcolaFinto([{ ok: true, giro: giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)] }) }]);
    await cercaGiroAuto(
      richiesta({ tappe, arrivo_entro: '2026-12-17T12:00:00+01:00' }),
      env, t2.consuma, fetchFinto().fetchFn, ROMA, c2.calcola,
    );
    expect(t2.consumate).toEqual([['routes_pro', 4]]);

    const c3 = calcolaFinto([{ ok: true, giro: giro() }]);
    const negata = await cercaGiroAuto(
      richiesta({ tappe }), env, tetto({ routes_pro: 1 }).consuma, fetchFinto().fetchFn, ROMA, c3.calcola);
    expect(c3.chiamate).toHaveLength(0);
    expect(negata.percorsi).toEqual([]);
    expect(negata.avvisi).toEqual(['Servizio orari al limite per oggi']);
    expect(negata.pedaggi_controllati).toBe(false);
    expect(negata.testo).toContain('Servizio orari al limite per oggi');
  });

  it('arrivo entro con partenza già passata: subito e un solo calcolo', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const c = calcolaFinto([{ ok: true, giro: giro({ legs: [leg(40), leg(40)] }) }]);
    const r = await cercaGiroAuto(
      richiesta({ tappe, arrivo_entro: '2026-12-17T09:00:00+01:00' }),
      env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola,
    );
    expect(c.chiamate).toHaveLength(1);
    expect(r.partenza_per_arrivo).toEqual({
      arrivo_iso: '2026-12-17T09:00:00+01:00',
      partenza_iso: '2026-12-17T08:00:00+01:00',
      durata_min: 80,
      subito: true,
    });
    expect(r.tappe?.[0]?.arrivo_iso).toBe('2026-12-17T08:40:00+01:00');
  });

  it('arrivo entro: stima, secondo calcolo, margine e orari con soste', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 60 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
    ];
    const g = giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)] });
    const c = calcolaFinto([{ ok: true, giro: g }, { ok: true, giro: g }]);
    const r = await cercaGiroAuto(
      richiesta({ tappe, arrivo_entro: '2026-12-17T12:00:00+01:00' }),
      env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola,
    );
    expect(c.chiamate).toHaveLength(2);
    expect(c.chiamate[0]!.o.partenzaMs).toBe(Date.parse('2026-12-17T07:00:00Z'));
    expect(c.chiamate[1]!.o.partenzaMs).toBe(Date.parse('2026-12-17T10:22:00+01:00'));
    expect(c.chiamate[1]!.o.ordineFisso).toEqual([0, 1]);
    expect(r.partenza_per_arrivo).toEqual({
      arrivo_iso: '2026-12-17T12:00:00+01:00',
      partenza_iso: '2026-12-17T10:12:00+01:00',
      durata_min: 38,
      subito: false,
      margine_min: 10,
    });
    expect(r.tappe?.map((t) => [t.arrivo_iso, t.ripartenza_iso])).toEqual([
      ['2026-12-17T10:22:00+01:00', '2026-12-17T11:22:00+01:00'],
      ['2026-12-17T11:42:00+01:00', '2026-12-17T11:42:00+01:00'],
    ]);
    expect(r.arrivo_finale_iso).toBe('2026-12-17T11:50:00+01:00');
    expect(r.guida_min).toBe(38);
    expect(r.soste_min).toBe(60);
  });

  it('ripiego in posizione 1: frase sul traffico stimato', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 60 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
    ];
    const c = calcolaFinto([{
      ok: true, giro: giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)], ripieghi: [1] }),
    }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.avvisi).toContain('Dopo la sosta a Colosseo il traffico è stimato all\'ora di partenza.');
  });

  it('ordine migliore: invariato false, cambiato true, fisso assente', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 0 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
    ];
    const uguale = calcolaFinto([{ ok: true, giro: giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)] }) }]);
    const r1 = await cercaGiroAuto(
      richiesta({ tappe, ordine: 'migliore' }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, uguale.calcola);
    expect(r1.ordine_migliore).toBe(false);

    const cambiato = calcolaFinto([{ ok: true, giro: giro({ ordine: [1, 0], legs: [leg(10), leg(20), leg(8)] }) }]);
    const r2 = await cercaGiroAuto(
      richiesta({ tappe, ordine: 'migliore' }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, cambiato.calcola);
    expect(r2.ordine_migliore).toBe(true);
    expect(r2.tappe?.map((t) => t.nome)).toEqual(['Trastevere', 'Colosseo']);

    const fisso = calcolaFinto([{ ok: true, giro: giro({ ordine: [0, 1], legs: [leg(10), leg(20), leg(8)] }) }]);
    const r3 = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, fisso.calcola);
    expect(r3).not.toHaveProperty('ordine_migliore');
  });

  it('senza orario a luglio: ISO con +02:00', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const c = calcolaFinto([{ ok: true, giro: giro({ legs: [leg(10), leg(10)] }) }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, LUGLIO, c.calcola);
    expect(r.tappe?.[0]?.arrivo_iso).toBe('2026-07-01T09:10:00+02:00');
    expect(r.arrivo_finale_iso).toBe('2026-07-01T09:20:00+02:00');
    expect(r.orario_futuro).toBe(false);
    expect(r.partenza_iso).toBeUndefined();
  });

  it('ordine [2, 0, 1]: nomi, indici chiesti, soste e link nell\'ordine usato', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 10 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
      { luogo: 'Pantheon, Roma', sosta_min: 5 },
    ];
    const g = giro({ ordine: [2, 0, 1], legs: [leg(5), leg(6), leg(7), leg(8)] });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(
      richiesta({ tappe, ordine: 'migliore' }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.tappe?.map((t) => t.nome)).toEqual(['Pantheon', 'Colosseo', 'Trastevere']);
    expect(r.tappe?.map((t) => t.indice_chiesto)).toEqual([3, 1, 2]);
    expect(r.tappe?.map((t) => t.sosta_min)).toEqual([5, 10, 0]);
    expect(r.tappe?.map((t) => t.arrivo_iso)).toEqual([
      '2026-12-17T08:05:00+01:00',
      '2026-12-17T08:16:00+01:00',
      '2026-12-17T08:33:00+01:00',
    ]);
    expect(r.tappe?.map((t) => t.ripartenza_iso)).toEqual([
      '2026-12-17T08:10:00+01:00',
      '2026-12-17T08:26:00+01:00',
      '2026-12-17T08:33:00+01:00',
    ]);
    expect(r.link_maps).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=Piazza%20Venezia%2C%20Roma'
      + '&destination=Vaticano&waypoints=Pantheon%2C%20Roma%7CColosseo%2C%20Roma%7CTrastevere%2C%20Roma'
      + '&travelmode=driving');
  });

  it('percorso: somme, ritardo, distanza a un decimale e pedaggio da Google', async () => {
    const tappe: Tappa[] = [
      { luogo: 'Colosseo, Roma', sosta_min: 0 },
      { luogo: 'Trastevere, Roma', sosta_min: 0 },
    ];
    const g = giro({
      ordine: [0, 1],
      legs: [
        leg(10, { durata_statica_min: 8, distanza_km: 2.34 }),
        leg(20, { durata_statica_min: 18, distanza_km: 4.56 }),
        leg(8, { durata_statica_min: 8, distanza_km: 3.11 }),
      ],
      descrizione: 'Via A',
      etichette: ['FUEL_EFFICIENT'],
      avvisi_google: ['Questo percorso include pedaggi.', 'Questo percorso prevede un tratto in autostrada.'],
      avvisi_chiamate: [['Questo percorso include pedaggi.', 'Questo percorso prevede un tratto in autostrada.']],
    });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.percorsi).toEqual([{
      durata_min: 38,
      durata_statica_min: 34,
      ritardo_min: 4,
      distanza_km: 10,
      descrizione: 'Via A',
      etichette: ['FUEL_EFFICIENT'],
      avvisi_google: g.avvisi_google,
      pedaggio: { presente: true },
    }]);
    expect(r.pedaggi_controllati).toBe(true);
    expect(r.partenze).toEqual([]);
  });

  it.each([
    ['quota', 'x', ['Servizio orari al limite per oggi']],
    ['configurazione', 'Chiave errata', ['Servizio orari: Chiave errata']],
    ['server', 'x', ['Servizio orari non disponibile']],
    ['tempo', 'x', ['Servizio orari non disponibile']],
    ['vuoto', 'x', []],
  ] as const)('errore del calcolo %s', async (motivo, dettaglio, avvisi) => {
    const c = calcolaFinto([{ ok: false, motivo, dettaglio }]);
    const r = await cercaGiroAuto(richiesta(), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.avvisi).toEqual(avvisi);
    expect(r.percorsi).toEqual([]);
    expect(r.pedaggi_controllati).toBe(false);
    expect(r.testo).toContain(avvisi[0] ?? 'Nessun percorso in auto trovato.');
  });

  it('pedaggio: avvisi in chiamate diverse non danno pedaggio, sì avviso zona a pagamento', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const P = 'Il percorso prevede il pagamento di pedaggi.';
    const A = 'Questo percorso prevede un tratto in autostrada.';
    const g = giro({
      avvisi_google: [A, P],
      avvisi_chiamate: [[A], [P]],
    });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.percorsi[0]!.pedaggio?.presente).toBe(false);
    expect(r.testo).not.toContain("C'è un pedaggio.");
    expect(r.avvisi.filter((a) => a === AVVISO_A_PAGAMENTO)).toHaveLength(1);
  });

  it('pedaggio: pedaggio e autostrada nella stessa chiamata', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const P = 'Il percorso prevede il pagamento di pedaggi.';
    const A = 'Questo percorso prevede un tratto in autostrada.';
    const g = giro({ avvisi_chiamate: [[], [P, A]] });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.percorsi[0]!.pedaggio?.presente).toBe(true);
    expect(r.testo).toContain("C'è un pedaggio.");
    expect(r.avvisi).not.toContain(AVVISO_A_PAGAMENTO);
  });

  it('zona a pagamento: due chiamate con solo pedaggio danno un solo avviso', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const P = 'Il percorso prevede il pagamento di pedaggi.';
    const g = giro({ avvisi_chiamate: [[P], [P]] });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.avvisi.filter((a) => a === AVVISO_A_PAGAMENTO)).toHaveLength(1);
  });

  it('zona a pagamento: avviso prima della frase del ripiego', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 60 }];
    const P = 'Il percorso prevede il pagamento di pedaggi.';
    const g = giro({ avvisi_chiamate: [[P]], ripieghi: [1] });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(richiesta({ tappe }), env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola);
    expect(r.avvisi).toEqual([
      AVVISO_A_PAGAMENTO,
      'Dopo la sosta a Colosseo il traffico è stimato all\'ora di partenza.',
    ]);
  });

  it('zona a pagamento: nessun avviso se la destinazione è in una ZTL nota', async () => {
    const tappe: Tappa[] = [{ luogo: 'Colosseo, Roma', sosta_min: 0 }];
    const P = 'Il percorso prevede il pagamento di pedaggi.';
    const g = giro({ avvisi_chiamate: [[P]] });
    const c = calcolaFinto([{ ok: true, giro: g }]);
    const r = await cercaGiroAuto(
      richiesta({ tappe, destinazione: { lat: 41.8992, lon: 12.4731 } }),
      env, tetto().consuma, fetchFinto().fetchFn, ROMA, c.calcola,
    );
    expect(r.avvisi.some((a) => a.includes('ZTL'))).toBe(true);
    expect(r.avvisi).not.toContain(AVVISO_A_PAGAMENTO);
  });

  it('cerca passa chiave e fetchFn a Google Routes', async () => {
    const f = fetchFinto();
    const calcola: CalcolaGiro = async (origine, _tappe, destinazione, _o, cerca) => {
      const esito = await cerca(origine, [], destinazione, { evita: [], ottimizza: false });
      expect(esito.ok).toBe(true);
      return { ok: true, giro: giro() };
    };
    const r = await cercaGiroAuto(
      richiesta({ tappe: [{ luogo: 'Colosseo, Roma', sosta_min: 0 }] }),
      env, tetto().consuma, f.fetchFn, ROMA, calcola);
    expect(r.percorsi).toHaveLength(1);
    expect(f.chiamate).toHaveLength(1);
    const headers = f.chiamate[0]!.init.headers as Record<string, string>;
    expect(headers['X-Goog-Api-Key']).toBe('k');
  });
});
