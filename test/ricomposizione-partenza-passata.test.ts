import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import type { RispostaAuto } from '../src/auto/tipi';
import type { Fetch } from '../src/tipi';

const ORE_8_E_30 = () => new Date('2026-12-18T07:00:30Z');             // 08:00:30 a Roma

// Google come il vero: un departureTime passato per l'auto è un 400.
function rete() {
  const corpi: Record<string, unknown>[] = [];
  const fetchFn = (async (url: unknown, init?: RequestInit) => {
    if (!String(url).includes('routes.googleapis')) return new Response('[]');
    const corpo = JSON.parse(String(init?.body));
    corpi.push(corpo);
    if (typeof corpo.departureTime === 'string' && Date.parse(corpo.departureTime) <= ORE_8_E_30().getTime()) {
      return new Response('{"error":{"code":400}}', { status: 400 });
    }
    return new Response(JSON.stringify({ routes: [{ duration: '1200s', staticDuration: '1200s', distanceMeters: 9000,
      description: 'Via Aurelia', routeLabels: ['DEFAULT_ROUTE'], warnings: [] }] }));
  }) as unknown as Fetch;
  return { fetchFn, corpi };
}
async function auto(input: object, f: Fetch) {
  const out = await gestisciAuto(input, (r) => cercaPercorsoAuto(r, { GOOGLE_MAPS_KEY: 'k' },
    async () => true, f, ORE_8_E_30), ORE_8_E_30);
  return { righe: out.content[0].text.split('\n'), r: out.structuredContent as RispostaAuto };
}
const viaggio = { origine: 'Roma Termini', destinazione: 'Piazza San Pietro, Roma' };

describe('ricomposizione: partenza appena passata', () => {
  it('«parto alle 8» detto alle 8:00:30: percorso col traffico di ora, nessun 400', async () => {
    const { fetchFn, corpi } = rete();
    const { righe, r } = await auto({ ...viaggio, partenza: '2026-12-18T08:00:00+01:00' }, fetchFn);
    expect(corpi[0]).not.toHaveProperty('departureTime');
    expect(r.percorsi).toHaveLength(1);
    expect(r.percorsi[0]!.durata_min).toBe(20);
    expect(righe.join('\n')).not.toContain('Servizio orari');
  });

  it('partenza futura: departureTime com\'è', async () => {
    const { fetchFn, corpi } = rete();
    const { r } = await auto({ ...viaggio, partenza: '2026-12-18T08:20:00+01:00' }, fetchFn);
    expect(corpi[0]!.departureTime).toBe('2026-12-18T08:20:00+01:00');
    expect(r.orario_futuro).toBe(true);
  });
});
