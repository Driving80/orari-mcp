import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import { AVVISO_A_PAGAMENTO } from '../src/auto/tipi';
import type { RispostaAuto } from '../src/auto/tipi';
import type { Fetch } from '../src/tipi';

const ORE_8 = () => new Date('2026-12-18T07:00:00Z');                  // 08:00 a Roma
const ORE_8_E_30 = () => new Date('2026-12-18T07:00:30Z');             // 08:00:30 a Roma
const origine = { lat: 41.9, lon: 12.5 };
const PEDAGGIO = 'Il percorso prevede il pagamento di pedaggi.';
const AUTOSTRADA = 'Questo percorso prevede un tratto in autostrada.';
const RIPIEGO = "Dopo la sosta a Colosseo il traffico è stimato all'ora di partenza.";
const leg = { duration: '600s', staticDuration: '600s', distanceMeters: 2000 };

// Ogni chiamata: un leg da 10 minuti per fermata. Il tratto dopo la sosta parte da «Colosseo, Roma».
function rete(o: { passo1?: string[]; tratto?: string[] | 'errore' } = {}) {
  const corpi: Record<string, unknown>[] = [];
  const fetchFn = (async (url: unknown, init?: RequestInit) => {
    if (!String(url).includes('routes.googleapis')) return new Response('[]');        // geocoder: nessuna ZTL
    const corpo = JSON.parse(String(init?.body));
    corpi.push(corpo);
    const dopoSosta = corpo.origin?.address === 'Colosseo, Roma';
    if (dopoSosta && o.tratto === 'errore') return new Response('{}', { status: 500 });
    const warnings = dopoSosta ? o.tratto ?? [] : o.passo1 ?? [];
    const legs = Array.from({ length: (corpo.intermediates ?? []).length + 1 }, () => leg);
    return new Response(JSON.stringify({ routes: [{ legs, warnings }] }));
  }) as unknown as Fetch;
  return { fetchFn, corpi };
}
async function auto(input: object, f: Fetch, adesso = ORE_8) {
  const out = await gestisciAuto(input, (r) => cercaPercorsoAuto(r, { GOOGLE_MAPS_KEY: 'k' },
    async () => true, f, adesso), adesso);
  return { righe: out.content[0].text.split('\n'), r: out.structuredContent as RispostaAuto };
}
const giro = { origine, destinazione: 'Vaticano, Roma',
  tappe: [{ luogo: 'Colosseo, Roma', sosta_min: 60 }, { luogo: 'Trastevere, Roma' }] };
const corto = { origine, destinazione: 'Vaticano, Roma', tappe: [{ luogo: 'Colosseo, Roma' }] };

describe('ricomposizione tappe, correzioni', () => {
  it('pedaggio e autostrada in chiamate diverse: niente pedaggio, zona a pagamento', async () => {
    const { fetchFn, corpi } = rete({ passo1: [AUTOSTRADA], tratto: [PEDAGGIO] });
    const { righe, r } = await auto(giro, fetchFn);
    expect(corpi).toHaveLength(2);
    expect(r.percorsi[0]!.pedaggio).toEqual({ presente: false });
    expect(righe).not.toContain("C'è un pedaggio.");
    expect(r.avvisi).toEqual([AVVISO_A_PAGAMENTO]);
    expect(righe).toContain(AVVISO_A_PAGAMENTO);
  });

  it('pedaggio e autostrada nella stessa chiamata del tratto: pedaggio, nessuna zona a pagamento', async () => {
    const { fetchFn } = rete({ passo1: [], tratto: [PEDAGGIO, AUTOSTRADA] });
    const { righe, r } = await auto(giro, fetchFn);
    expect(r.percorsi[0]!.pedaggio).toEqual({ presente: true });
    expect(righe).toContain("C'è un pedaggio.");
    expect(r.avvisi).not.toContain(AVVISO_A_PAGAMENTO);
  });

  it('tratto in errore: vale il passo 1, zona a pagamento prima della frase del ripiego', async () => {
    const { fetchFn } = rete({ passo1: [PEDAGGIO], tratto: 'errore' });
    const { righe, r } = await auto(giro, fetchFn);
    expect(r.percorsi[0]!.pedaggio).toEqual({ presente: false });
    expect(r.avvisi).toEqual([AVVISO_A_PAGAMENTO, RIPIEGO]);
    expect(righe).not.toContain("C'è un pedaggio.");
  });

  it('partenza nel minuto corrente: nessun departureTime nel passato', async () => {
    const { fetchFn, corpi } = rete();
    await auto({ ...corto, partenza: '2026-12-18T08:00:45+01:00' }, fetchFn, ORE_8_E_30);
    expect(corpi).toHaveLength(1);
    expect(corpi[0]).not.toHaveProperty('departureTime');
  });

  it('partenza nei minuti dopo: departureTime al minuto, come prima', async () => {
    const { fetchFn, corpi } = rete();
    await auto({ ...corto, partenza: '2026-12-18T08:05:45+01:00' }, fetchFn, ORE_8_E_30);
    expect(corpi[0]!.departureTime).toBe('2026-12-18T08:05:00+01:00');
  });
});
