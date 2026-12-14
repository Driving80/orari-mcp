import { describe, expect, it, vi } from 'vitest';
import { cercaParcheggi, chiamatePlaces } from '../../src/parcheggi/places';
import type { Fetch } from '../../src/tipi';

const CENTRO = { latitude: 45, longitude: 9 };
const posto = (nome: string, gradiNord: number) => ({
  displayName: { text: nome },
  formattedAddress: `Via Finta ${nome}, Borgo`,
  location: { latitude: 45 + gradiNord, longitude: 9 },
});

/** fetch finto: restituisce le risposte in fila. */
function finto(...risposte: (object | number | Error)[]) {
  return vi.fn(async (_url: string, _init: RequestInit) => {
    const r = risposte.shift();
    if (r instanceof Error) throw r;
    return typeof r === 'number' ? new Response('{}', { status: r }) : new Response(JSON.stringify(r));
  });
}
const come = (f: ReturnType<typeof finto>) => f as unknown as Fetch;
const corpo = (f: ReturnType<typeof finto>, i: number) => JSON.parse(f.mock.calls[i][1].body as string);
const campi = (f: ReturnType<typeof finto>, i: number) => f.mock.calls[i][1].headers as Record<string, string>;
const coordinate = { lat: 45, lon: 9 };

describe('cercaParcheggi', () => {
  it('testo: due chiamate, la seconda con locationBias sul primo risultato', async () => {
    const f = finto({ places: [{ location: CENTRO }] }, { places: [posto('A', 0.001)] });
    const esito = await cercaParcheggi({ vicino_a: 'piazza inventata', quanti: 3 }, 'k', come(f));
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[0][0]).toBe('https://places.googleapis.com/v1/places:searchText');
    expect(corpo(f, 0)).toEqual({ textQuery: 'piazza inventata', pageSize: 1, languageCode: 'it' });
    expect(campi(f, 0)['X-Goog-FieldMask']).toBe('places.location');
    expect(campi(f, 0)['X-Goog-Api-Key']).toBe('k');
    expect(corpo(f, 1)).toEqual({
      textQuery: 'parcheggio', includedType: 'parking', languageCode: 'it', pageSize: 10,
      locationBias: { circle: { center: CENTRO, radius: 800 } },
    });
    expect(campi(f, 1)['X-Goog-FieldMask']).toBe('places.displayName,places.formattedAddress,places.location');
    expect(esito).toMatchObject({ ok: true, centro: coordinate });
  });

  it('coordinate: una chiamata', async () => {
    const f = finto({ places: [posto('A', 0.001)] });
    await cercaParcheggi({ vicino_a: coordinate, quanti: 3 }, 'k', come(f));
    expect(f).toHaveBeenCalledTimes(1);
    expect(corpo(f, 0).locationBias.circle.center).toEqual(CENTRO);
  });

  it('ordine e distanza', async () => {
    const f = finto({ places: [posto('Lontano', 0.005), posto('Vicino', 0.001), posto('Medio', 0.003)] });
    const esito = await cercaParcheggi({ vicino_a: coordinate, quanti: 2 }, 'k', come(f));
    if (!esito.ok) throw new Error(esito.dettaglio);
    expect(esito.parcheggi.map((p) => p.nome)).toEqual(['Vicino', 'Medio']);
    expect(esito.parcheggi.map((p) => p.distanza_m)).toEqual([110, 330]);
    expect(esito.parcheggi[0]).toMatchObject({
      indirizzo: 'Via Finta Vicino, Borgo',
      punto: { lat: 45.001, lon: 9 },
      link_maps: 'https://www.google.com/maps/search/?api=1&query=Vicino%2C%20Via%20Finta%20Vicino%2C%20Borgo',
    });
  });

  it('nessun parcheggio intorno: elenco vuoto', async () => {
    const esito = await cercaParcheggi({ vicino_a: coordinate, quanti: 3 }, 'k', come(finto({})));
    expect(esito).toEqual({ ok: true, centro: coordinate, parcheggi: [] });
  });

  it.each([
    ['429', 429, 'quota'],
    ['403', 403, 'configurazione'],
    ['500', 500, 'server'],
    ['tempo scaduto', new DOMException('x', 'TimeoutError'), 'tempo'],
    ['rete', new Error('x'), 'server'],
    ['primo passo vuoto', {}, 'vuoto'],
  ])('errore: %s', async (_nome, risposta, motivo) => {
    const f = finto(risposta as object);
    const esito = await cercaParcheggi({ vicino_a: 'piazza inventata', quanti: 3 }, 'k', come(f));
    expect(esito).toMatchObject({ ok: false, motivo });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('conta le chiamate', () => {
    expect(chiamatePlaces({ vicino_a: 'piazza inventata', quanti: 3 })).toBe(2);
    expect(chiamatePlaces({ vicino_a: coordinate, quanti: 3 })).toBe(1);
  });
});
