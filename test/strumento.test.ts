import { describe, expect, it, vi } from 'vitest';
import { gestisciItinerari } from '../src/strumento';
import type { Richiesta, RispostaOrari } from '../src/tipi';

const risposta: RispostaOrari = {
  fonte: 'google', tempo_reale: 'ignoto', fuso: 'Europe/Budapest', destinazione: null,
  itinerari: [], link_maps: 'https://maps.example', attribuzione: 'test', avvisi: [], testo: 'Prendi la M1',
};
const finta = () => vi.fn(async (_r: Richiesta) => risposta);
const origine = { lat: 47.5, lon: 19.05 };
const destinazione = 'Széchenyi fürdő, Budapest';

describe('gestisciItinerari', () => {
  it('inoltra la richiesta', async () => {
    const cerca = finta();
    const esito = await gestisciItinerari({ origine, destinazione }, cerca);
    expect(cerca).toHaveBeenCalledWith({ origine, destinazione, preferenza: 'veloce', fonte: 'auto' });
    expect(esito.content[0].text).toBe(risposta.testo);
    expect(esito.structuredContent).toEqual(risposta);
    expect(esito.isError).toBeUndefined();
  });

  it('partenza e arrivo insieme', async () => {
    const cerca = finta();
    const esito = await gestisciItinerari(
      { origine, destinazione, partenza: '2026-12-14T10:00:00+01:00', arrivo_entro: '2026-12-14T11:00:00+01:00' },
      cerca,
    );
    expect(esito.isError).toBe(true);
    expect(esito.content[0].text).toBe("Indica l'ora di partenza oppure quella di arrivo, non entrambe.");
    expect(cerca).not.toHaveBeenCalled();
  });

  it('ingresso non valido', async () => {
    const cerca = finta();
    const esito = await gestisciItinerari({ origine, destinazione: '' }, cerca);
    expect(esito.isError).toBe(true);
    expect(esito.content[0].text).toContain('destinazione');
    expect(esito.content[0].text).not.toContain('\n');
    expect(cerca).not.toHaveBeenCalled();
  });

  it('cerca che fallisce', async () => {
    const esito = await gestisciItinerari({ origine, destinazione }, async () => {
      throw new Error('quota');
    });
    expect(esito.isError).toBe(true);
    expect(esito.content[0].text).toBe('Servizio orari non disponibile: quota');
    expect(esito.content[0].text).not.toMatch(/^    at /m);
  });
});
