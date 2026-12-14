import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cercaParcheggiRisposta } from '../../src/parcheggi/regia';
import { gestisciParcheggi, schemaParcheggi } from '../../src/parcheggi/strumento';
import type { RichiestaParcheggi, RispostaParcheggi } from '../../src/auto/tipi';
import type { Fetch } from '../../src/tipi';

const env = { GOOGLE_MAPS_KEY: 'k' };
const coordinate = { lat: 45, lon: 9 };
const posto = {
  displayName: { text: 'Garage Inventato' }, formattedAddress: 'Via Finta 1, Borgo',
  location: { latitude: 45.001, longitude: 9 },
};
const finto = (r: object | number | Error) =>
  vi.fn(async () => {
    if (r instanceof Error) throw r;
    return typeof r === 'number' ? new Response('{}', { status: r }) : new Response(JSON.stringify(r));
  });
const come = (f: ReturnType<typeof finto>) => f as unknown as Fetch;
const si = async () => true;

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('cercaParcheggiRisposta', () => {
  it('tetto finito: nessuna chiamata, solo l\'avviso', async () => {
    const f = finto({});
    const consuma = vi.fn(async () => false);
    const r = await cercaParcheggiRisposta({ vicino_a: 'piazza inventata', quanti: 3 }, env, consuma, come(f));
    expect(consuma).toHaveBeenCalledWith('places', 2);
    expect(f).not.toHaveBeenCalled();
    expect(r).toEqual({
      parcheggi: [], avvisi: ['Servizio orari al limite per oggi'], attribuzione: '',
      testo: 'Servizio orari al limite per oggi',
    });
  });

  it('risultati: attribuzione, testo e log senza luoghi', async () => {
    const consuma = vi.fn(si);
    const r = await cercaParcheggiRisposta({ vicino_a: coordinate, quanti: 3 }, env, consuma, come(finto({ places: [posto] })));
    expect(consuma).toHaveBeenCalledWith('places', 1);
    expect(r.parcheggi.map((p) => p.nome)).toEqual(['Garage Inventato']);
    expect(r.avvisi).toEqual([]);
    expect(r.attribuzione).toBe('Dati: Google Maps');
    expect(r.testo.split('\n')[0]).toMatch(/^Garage Inventato, a \d+ metri, Via Finta 1, Borgo\.$/);
    expect(r.testo.split('\n').at(-1)).toBe('Dati: Google Maps');
    expect(log).toHaveBeenCalledTimes(1);
    const riga = JSON.parse(log.mock.calls[0][0] as string);
    expect(riga).toEqual({ fonte: 'google-places', esito: 'ok', ms: expect.any(Number) });
  });

  it('esito vuoto', async () => {
    const r = await cercaParcheggiRisposta({ vicino_a: 'luogo che non esiste', quanti: 3 }, env, si, come(finto({})));
    expect(r.avvisi).toEqual([]);
    expect(r.testo).toBe('Nessun parcheggio trovato qui vicino.\nDati: Google Maps');
    expect(JSON.parse(log.mock.calls[0][0] as string).esito).toBe('vuoto');
  });

  it.each([
    [429, 'quota', 'Servizio orari al limite per oggi'],
    [403, 'configurazione', 'Servizio orari: Google Places ha risposto HTTP 403'],
    [500, 'server', 'Servizio orari non disponibile'],
    [Object.assign(new Error('x'), { name: 'TimeoutError' }), 'tempo', 'Servizio orari non disponibile'],
  ])('guasto %s', async (guasto, motivo, avviso) => {
    const r = await cercaParcheggiRisposta({ vicino_a: coordinate, quanti: 3 }, env, si, come(finto(guasto)));
    expect(r).toEqual({ parcheggi: [], avvisi: [avviso], attribuzione: '', testo: avviso });
    expect(JSON.parse(log.mock.calls[0][0] as string).esito).toBe(motivo);
  });
});

describe('gestisciParcheggi', () => {
  const risposta: RispostaParcheggi = { parcheggi: [], avvisi: [], attribuzione: 'Dati: Google Maps', testo: 'ok' };
  const finta = () => vi.fn(async (_r: RichiestaParcheggi) => risposta);

  it('quanti è 3 se manca', async () => {
    const cerca = finta();
    const esito = await gestisciParcheggi({ vicino_a: 'piazza inventata' }, cerca);
    expect(cerca).toHaveBeenCalledWith({ vicino_a: 'piazza inventata', quanti: 3 });
    expect(esito).toEqual({ content: [{ type: 'text', text: 'ok' }], structuredContent: risposta });
  });

  it.each([0, 4, 1.5])('quanti %s: errore d\'ingresso', async (quanti) => {
    const cerca = finta();
    const esito = await gestisciParcheggi({ vicino_a: coordinate, quanti }, cerca);
    expect(esito.isError).toBe(true);
    expect(esito.content[0].text).toMatch(/^Ingresso non valido nel campo quanti: /);
    expect(cerca).not.toHaveBeenCalled();
  });

  it('cerca che fallisce: una riga', async () => {
    const esito = await gestisciParcheggi({ vicino_a: coordinate }, async () => { throw new Error('guasto\n    at x'); });
    expect(esito).toEqual({ content: [{ type: 'text', text: 'Servizio parcheggi non disponibile: guasto' }], isError: true });
  });

  it('lo schema richiede solo vicino_a', async () => {
    const { z } = await import('zod');
    expect(z.toJSONSchema(schemaParcheggi, { io: 'input' }).required).toEqual(['vicino_a']);
  });
});
