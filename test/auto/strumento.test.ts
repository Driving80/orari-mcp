import { describe, expect, it, vi } from 'vitest';
import { gestisciAuto, schemaAuto } from '../../src/auto/strumento';
import type { RichiestaAuto, RispostaAuto } from '../../src/auto/tipi';

const risposta: RispostaAuto = {
  percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: false,
  orario_futuro: false, link_maps: 'https://maps.example', attribuzione: 'Dati: Google Maps', testo: 'Prendi la A1',
};
const finta = () => vi.fn(async (_r: RichiestaAuto) => risposta);
const adesso = () => new Date('2026-12-14T10:00:00Z');
const base = { origine: { lat: 45.1, lon: 9.1 }, destinazione: 'Piazza Inventata, Borgofinto' };

async function rifiuta(input: unknown) {
  const cerca = finta();
  const esito = await gestisciAuto(input, cerca, adesso);
  expect(esito.isError).toBe(true);
  expect(esito.content[0].text).not.toContain('\n');
  expect(cerca).not.toHaveBeenCalled();
  return esito.content[0].text;
}

describe('gestisciAuto', () => {
  it('inoltra la richiesta coi predefiniti', async () => {
    const cerca = finta();
    const esito = await gestisciAuto(base, cerca, adesso);
    expect(cerca).toHaveBeenCalledWith({ ...base, evita: [], confronta_partenze: false });
    expect(esito).toEqual({ content: [{ type: 'text', text: risposta.testo }], structuredContent: risposta });
  });

  it('toglie i doppioni da evita', async () => {
    const cerca = finta();
    await gestisciAuto({ ...base, evita: ['pedaggi', 'traghetti', 'pedaggi'] }, cerca, adesso);
    expect(cerca.mock.calls[0][0].evita).toEqual(['pedaggi', 'traghetti']);
  });

  it('partenza e arrivo insieme', async () => {
    const testo = await rifiuta({ ...base, partenza: '2026-12-14T12:00:00+01:00', arrivo_entro: '2026-12-14T13:00:00+01:00' });
    expect(testo).toBe("Indica l'ora di partenza oppure quella di arrivo, non entrambe.");
  });

  it('confronto partenze con orario di arrivo', async () => {
    const testo = await rifiuta({ ...base, confronta_partenze: true, arrivo_entro: '2026-12-14T13:00:00+01:00' });
    expect(testo).toBe("Chiedi la partenza migliore oppure l'orario di arrivo, non entrambi.");
  });

  it('partenza passata di oltre 60 secondi', async () => {
    const testo = await rifiuta({ ...base, partenza: '2026-12-14T10:58:59+01:00' });
    expect(testo).toBe("L'ora di partenza è già passata.");
  });

  it('partenza passata di 60 secondi ammessa, offset invariato', async () => {
    const cerca = finta();
    await gestisciAuto({ ...base, partenza: '2026-12-14T10:59:00+01:00' }, cerca, adesso);
    expect(cerca.mock.calls[0][0].partenza).toBe('2026-12-14T10:59:00+01:00');
  });

  it('ingresso non valido', async () => {
    expect(await rifiuta({ ...base, destinazione: '' })).toMatch(/^Ingresso non valido nel campo destinazione: /);
    expect(await rifiuta({ ...base, evita: ['buche'] })).toMatch(/^Ingresso non valido nel campo evita\.0: /);
    expect(await rifiuta(undefined)).toMatch(/^Ingresso non valido nel campo richiesta: /);
  });

  it('cerca che fallisce: una riga senza stack', async () => {
    const esito = await gestisciAuto(base, async () => {
      throw new Error('quota\n    at x (y.ts:1)');
    }, adesso);
    expect(esito.isError).toBe(true);
    expect(esito.content[0].text).toBe('Servizio percorsi in auto non disponibile: quota');
  });

  it('lo schema si converte in JSON Schema', async () => {
    const { z } = await import('zod');
    expect(z.toJSONSchema(schemaAuto, { io: 'input' }).required).toEqual(['origine', 'destinazione']);
  });
});
