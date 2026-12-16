import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { gestisciItinerari, luogo } from '../src/strumento';
import { gestisciAuto } from '../src/auto/strumento';
import { gestisciParcheggi } from '../src/parcheggi/strumento';
import type { Richiesta, RispostaOrari } from '../src/tipi';
import type { RichiestaAuto, RichiestaParcheggi, RispostaAuto, RispostaParcheggi } from '../src/auto/tipi';

const rispostaOrari: RispostaOrari = {
  fonte: 'google', tempo_reale: 'ignoto', fuso: 'Europe/Rome', destinazione: null,
  itinerari: [], link_maps: 'https://maps.example', attribuzione: 'test', avvisi: [], testo: 'ok',
};
const rispostaAuto: RispostaAuto = {
  percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: false,
  orario_futuro: false, link_maps: 'https://maps.example', attribuzione: 'Dati: Google Maps', testo: 'ok',
};
const rispostaParcheggi: RispostaParcheggi = { parcheggi: [], avvisi: [], attribuzione: 'Dati: Google Maps', testo: 'ok' };

describe('luogo: coordinate scritte dentro un testo', () => {
  it.each([
    ['{"lat":41.86101762023281,"lon":12.442544929083846}', { lat: 41.86101762023281, lon: 12.442544929083846 }],
    ['  {"lat": 41.86, "lon": 12.44}  ', { lat: 41.86, lon: 12.44 }],
    ['41.861, 12.4425', { lat: 41.861, lon: 12.4425 }],
    ['-33.8688,151.2093', { lat: -33.8688, lon: 151.2093 }],
    [{ lat: 41.86, lon: 12.44 }, { lat: 41.86, lon: 12.44 }],
    ['Monteverde, Roma', 'Monteverde, Roma'],
    ['  Colosseo, Roma  ', 'Colosseo, Roma'],
    ['{"lat":"41.86","lon":"12.44"}', '{"lat":"41.86","lon":"12.44"}'],
    ['{"lat":95,"lon":12}', '{"lat":95,"lon":12}'],
    ['{"lat":41.86,"lon":12.44,"città":"Roma"}', '{"lat":41.86,"lon":12.44,"città":"Roma"}'],
    ['41.86, 12.44, Roma', '41.86, 12.44, Roma'],
    ['Via Roma 41, 12', 'Via Roma 41, 12'],
  ])('%j diventa %j', (ingresso, atteso) => {
    const letto = luogo.safeParse(ingresso);
    expect(letto.success).toBe(true);
    if (letto.success) expect(letto.data).toEqual(atteso);
  });

  it.each(['', '   '])('testo vuoto %j: errore di validazione', (ingresso) => {
    expect(luogo.safeParse(ingresso).success).toBe(false);
  });

  it('lo schema pubblicato non cambia', () => {
    expect(z.toJSONSchema(luogo, { io: 'input' })).toEqual({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      anyOf: [
        {
          type: 'object',
          properties: { lat: { type: 'number' }, lon: { type: 'number' } },
          required: ['lat', 'lon'],
        },
        { type: 'string', minLength: 1 },
      ],
    });
  });
});

describe('gli strumenti riconoscono le coordinate dentro un testo', () => {
  it('gestisciParcheggi: vicino_a JSON arriva oggetto alla ricerca', async () => {
    const cerca = vi.fn(async (_r: RichiestaParcheggi) => rispostaParcheggi);
    await gestisciParcheggi({ vicino_a: '{"lat":41.86,"lon":12.44}' }, cerca);
    expect(cerca).toHaveBeenCalledWith({ vicino_a: { lat: 41.86, lon: 12.44 }, quanti: 3 });
  });

  it('gestisciAuto: origine coordinate, destinazione testo', async () => {
    const cerca = vi.fn(async (_r: RichiestaAuto) => rispostaAuto);
    await gestisciAuto({ origine: '41.86, 12.44', destinazione: 'Colosseo, Roma' }, cerca);
    const richiesta = cerca.mock.calls[0][0];
    expect(richiesta.origine).toEqual({ lat: 41.86, lon: 12.44 });
    expect(richiesta.destinazione).toBe('Colosseo, Roma');
  });

  it('gestisciItinerari: origine JSON arriva oggetto alla ricerca', async () => {
    const cerca = vi.fn(async (_r: Richiesta) => rispostaOrari);
    await gestisciItinerari({ origine: '{"lat":41.86,"lon":12.44}', destinazione: 'Colosseo, Roma' }, cerca);
    const richiesta = cerca.mock.calls[0][0];
    expect(richiesta.origine).toEqual({ lat: 41.86, lon: 12.44 });
    expect(richiesta.destinazione).toBe('Colosseo, Roma');
  });
});
