import { describe, expect, it } from 'vitest';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaPercorsoAuto } from '../src/auto/regia';
import type { RispostaAuto } from '../src/auto/tipi';
import type { Fetch } from '../src/tipi';

const adesso = () => new Date('2026-12-17T15:00:00Z');
const origine = { lat: 41.871, lon: 12.466 };
const fiumicino = { lat: 41.8003, lon: 12.2389 };
const fine = [{ endLocation: { latLng: { latitude: 41.8003, longitude: 12.2389 } } }];
const autostrada = ['Questo percorso prevede un tratto in autostrada.'];
const percorsi = { routes: [
  { duration: '1440s', staticDuration: '900s', distanceMeters: 20600, description: 'A91', legs: fine, warnings: autostrada },
  { duration: '1560s', staticDuration: '960s', distanceMeters: 20600, description: 'V.le Isacco Newton e A91', legs: fine, warnings: autostrada },
] };
const fetchFn = (async (_u: unknown, init?: RequestInit) => new Response(JSON.stringify(
  new Headers(init?.headers).get('X-Goog-FieldMask') === 'routes.duration' ? { routes: [{ duration: '900s' }] } : percorsi,
))) as unknown as Fetch;
async function auto(input: object) {
  const out = await gestisciAuto(
    input, (r) => cercaPercorsoAuto(r, { GOOGLE_MAPS_KEY: 'k' }, async () => true, fetchFn, adesso), adesso);
  return { testo: out.content[0].text, r: out.structuredContent as RispostaAuto };
}
const dir = 'https://www.google.com/maps/dir/41.871,12.466/41.8003,12.2389/data=!4m6!4m5!2m3!';

describe('ricomposizione C8', () => {
  it('arrivo entro: margine sulla partenza e link «arriva entro»', async () => {
    const { testo, r } = await auto({ origine, destinazione: fiumicino, arrivo_entro: '2026-12-18T08:30:00+01:00' });
    expect(testo.split('\n')[0]).toBe(
      'Per arrivare alle 08:30 parti entro le 08:10: col traffico previsto ci vogliono 15 minuti passando da A91.');
    expect(r.partenza_per_arrivo).toMatchObject(
      { partenza_iso: '2026-12-18T08:10:00+01:00', durata_min: 15, subito: false, margine_min: 5 });
    expect(r.link_maps).toBe(`${dir}6e1!7e2!8j1797582600!3e0`);
    expect(testo).toContain(`Percorso: ${r.link_maps}`);
  });

  it('partenza futura: link «parti alle»', async () => {
    const { r } = await auto({ origine, destinazione: fiumicino, partenza: '2026-12-18T08:00:00+01:00' });
    expect(r.link_maps).toBe(`${dir}6e0!7e2!8j1797580800!3e0`);
  });

  it('con evita o senza orario: il link di oggi', async () => {
    const conEvita = await auto(
      { origine, destinazione: fiumicino, arrivo_entro: '2026-12-18T08:30:00+01:00', evita: ['autostrade'] });
    expect(conEvita.r.link_maps).toBe('https://www.google.com/maps/dir/?api=1&origin=41.871,12.466'
      + '&destination=41.8003,12.2389&travelmode=driving&avoid=highways');
    const senzaOrario = await auto({ origine, destinazione: fiumicino });
    expect(senzaOrario.r.link_maps).not.toContain('data=');
  });
});
