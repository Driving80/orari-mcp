import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import type { RispostaAuto } from '../src/auto/tipi';
import type { Fetch } from '../src/tipi';

const adesso = () => new Date('2026-12-18T07:00:00Z');                 // 08:00 a Roma
const origine = { lat: 41.9, lon: 12.5 };
const leg = (min: number) => ({ duration: `${min * 60}s`, staticDuration: `${min * 60}s`, distanceMeters: 2000 });

function rete(opzioni: { passo2?: 'ok' | 'errore'; ordinato?: number[] } = {}) {
  const corpi: Record<string, unknown>[] = [];
  const fetchFn = (async (url: unknown, init?: RequestInit) => {
    if (!String(url).includes('routes.googleapis')) return new Response('[]');        // geocoder: nessun avviso
    const corpo = JSON.parse(String(init?.body));
    corpi.push(corpo);
    const n = (corpo.intermediates ?? []).length;
    const dopoSosta = corpo.origin?.address === 'Colosseo, Roma';
    if (dopoSosta && opzioni.passo2 === 'errore') return new Response('{}', { status: 500 });
    const minuti = dopoSosta ? [20, 8] : n === 3 ? [5, 6, 7, 8] : [10, 15, 7];
    return new Response(JSON.stringify({ routes: [{ legs: minuti.map(leg), warnings: [],
      ...(opzioni.ordinato ? { optimizedIntermediateWaypointIndex: opzioni.ordinato } : {}) }] }));
  }) as unknown as Fetch;
  return { fetchFn, corpi };
}
async function auto(input: object, f: Fetch, tetto = true) {
  const contate: number[] = [];
  const out = await gestisciAuto(input, (r) => cercaPercorsoAuto(r, { GOOGLE_MAPS_KEY: 'k' },
    async (_f, n) => { contate.push(n); return tetto; }, f, adesso), adesso);
  return { righe: out.content[0].text.split('\n'), r: out.structuredContent as RispostaAuto, contate };
}
const giro = { origine, destinazione: 'Vaticano, Roma',
  tappe: [{ luogo: 'Colosseo, Roma', sosta_min: 60 }, { luogo: 'Trastevere, Roma' }] };

describe('ricomposizione tappe, onda 2', () => {
  it('sosta: due chiamate, la seconda all\'ora di ripartenza', async () => {
    const { fetchFn, corpi } = rete();
    const { righe, r, contate } = await auto(giro, fetchFn);
    expect(contate).toEqual([2]);
    expect(corpi).toHaveLength(2);
    expect(corpi[1]!.departureTime).toBe('2026-12-18T09:10:00+01:00');
    expect(righe[0]).toBe('Due tappe. In auto 38 minuti col traffico previsto, più un\'ora di sosta.');
    expect(righe[1]).toBe('Arrivi: Colosseo alle 08:10, riparti alle 09:10; Trastevere alle 09:30; Vaticano alle 09:38.');
    expect(r.tappe?.map((t) => t.indice_chiesto)).toEqual([1, 2]);
    expect(r.link_maps).toBe('https://www.google.com/maps/dir/?api=1&origin=41.9,12.5&destination=Vaticano%2C%20Roma'
      + '&waypoints=Colosseo%2C%20Roma%7CTrastevere%2C%20Roma&travelmode=driving');
  });

  it('ordine migliore: tappe, testo e link nell\'ordine di Google', async () => {
    const { fetchFn, corpi } = rete({ ordinato: [2, 0, 1] });
    const tre = { origine, destinazione: 'Vaticano, Roma', ordine: 'migliore',
      tappe: [{ luogo: 'A, Roma' }, { luogo: 'B, Roma' }, { luogo: 'C, Roma' }] };
    const { righe, r } = await auto(tre, fetchFn);
    expect(corpi).toHaveLength(1);
    expect(corpi[0]!.optimizeWaypointOrder).toBe(true);
    expect(righe[0]).toBe('Tre tappe, ordine migliore: C, A, B. In auto 26 minuti col traffico previsto.');
    expect(righe[1]).toBe('Arrivi: C alle 08:05; A alle 08:11; B alle 08:18; Vaticano alle 08:26.');
    expect(r.tappe?.map((t) => t.indice_chiesto)).toEqual([3, 1, 2]);
    expect(r.link_maps).toContain('&waypoints=C%2C%20Roma%7CA%2C%20Roma%7CB%2C%20Roma&');
  });

  it('arrivo entro: due giri, margine sulla guida, orari dalla partenza detta', async () => {
    const { fetchFn, corpi } = rete();
    const { righe, r, contate } = await auto({ ...giro, arrivo_entro: '2026-12-18T12:00:00+01:00' }, fetchFn);
    expect(contate).toEqual([4]);
    expect(corpi).toHaveLength(4);
    expect(righe[0]).toBe('Per arrivare alle 12:00 parti entro le 10:12: in auto 38 minuti col traffico previsto, più un\'ora di sosta.');
    expect(righe[1]).toBe('Arrivi: Colosseo alle 10:22, riparti alle 11:22; Trastevere alle 11:42; Vaticano alle 11:50.');
    expect(r.partenza_per_arrivo).toEqual({ arrivo_iso: '2026-12-18T12:00:00+01:00',
      partenza_iso: '2026-12-18T10:12:00+01:00', durata_min: 38, subito: false, margine_min: 10 });
  });

  it('tratto dopo la sosta in errore: ripiego detto', async () => {
    const { fetchFn } = rete({ passo2: 'errore' });
    const { righe } = await auto(giro, fetchFn);
    expect(righe[1]).toBe('Arrivi: Colosseo alle 08:10, riparti alle 09:10; Trastevere alle 09:25; Vaticano alle 09:32.');
    expect(righe).toContain('Dopo la sosta a Colosseo il traffico è stimato all\'ora di partenza.');
  });

  it('tetto insufficiente: nessuna chiamata', async () => {
    const { fetchFn, corpi } = rete();
    const { righe } = await auto(giro, fetchFn, false);
    expect(corpi).toHaveLength(0);
    expect(righe[0]).toBe('Servizio orari al limite per oggi');
  });
});
