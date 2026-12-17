import { describe, expect, it, vi } from 'vitest';
import { gestisciAuto } from '../../src/auto/strumento';
import type { RichiestaAuto, RispostaAuto } from '../../src/auto/tipi';

const risposta: RispostaAuto = {
  percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: false,
  orario_futuro: false, link_maps: 'https://maps.example', attribuzione: 'Dati: Google Maps', testo: 'Prendi la A1',
};
const finta = () => vi.fn(async (_r: RichiestaAuto) => risposta);
const adesso = () => new Date('2026-12-14T10:00:00Z');
const base = { origine: { lat: 45.1, lon: 9.1 }, destinazione: 'Piazza Inventata, Borgofinto' };
const tappa = { luogo: 'Via Inventata 1, Borgofinto' };

async function rifiuta(input: unknown) {
  const cerca = finta();
  const esito = await gestisciAuto(input, cerca, adesso);
  expect(esito.isError).toBe(true);
  expect(esito.content[0].text).not.toContain('\n');
  expect(cerca).not.toHaveBeenCalled();
  return esito.content[0].text;
}

describe('gestisciAuto con le tappe', () => {
  it('mette la sosta predefinita a 0', async () => {
    const cerca = finta();
    await gestisciAuto({ ...base, tappe: [tappa] }, cerca, adesso);
    expect(cerca.mock.calls[0][0].tappe).toEqual([{ luogo: tappa.luogo, sosta_min: 0 }]);
  });

  it('accetta 9 tappe', async () => {
    const cerca = finta();
    const tappe = Array.from({ length: 9 }, (_, i) => ({ luogo: `Tappa ${i + 1}`, sosta_min: 0 }));
    const esito = await gestisciAuto({ ...base, tappe }, cerca, adesso);
    expect(esito.isError).toBeUndefined();
    expect(cerca).toHaveBeenCalledTimes(1);
    expect(cerca.mock.calls[0][0].tappe).toHaveLength(9);
  });

  it('rifiuta 10 tappe', async () => {
    const tappe = Array.from({ length: 10 }, (_, i) => ({ luogo: `Tappa ${i + 1}` }));
    expect(await rifiuta({ ...base, tappe })).toMatch(/^Ingresso non valido nel campo tappe: /);
  });

  it('rifiuta una sosta di 481 minuti', async () => {
    expect(await rifiuta({ ...base, tappe: [{ ...tappa, sosta_min: 481 }] })).toMatch(
      /^Ingresso non valido nel campo tappe\.0\.sosta_min: /,
    );
  });

  it('rifiuta una sosta non intera', async () => {
    expect(await rifiuta({ ...base, tappe: [{ ...tappa, sosta_min: 1.5 }] })).toMatch(
      /^Ingresso non valido nel campo tappe\.0\.sosta_min: /,
    );
  });

  it('trasforma le coordinate scritte in una tappa', async () => {
    const cerca = finta();
    await gestisciAuto(
      { ...base, tappe: [{ luogo: '{"lat":41.9,"lon":12.5}' }] },
      cerca,
      adesso,
    );
    expect(cerca.mock.calls[0][0].tappe?.[0].luogo).toEqual({ lat: 41.9, lon: 12.5 });
  });

  it("accetta l'ordine migliore", async () => {
    const cerca = finta();
    const esito = await gestisciAuto({ ...base, tappe: [tappa], ordine: 'migliore' }, cerca, adesso);
    expect(esito.isError).toBeUndefined();
    expect(cerca.mock.calls[0][0].ordine).toBe('migliore');
  });

  it('rifiuta tappe con confronto delle partenze', async () => {
    const testo = await rifiuta({ ...base, tappe: [tappa], confronta_partenze: true });
    expect(testo).toBe('Il confronto delle partenze non vale con le tappe: chiedilo senza tappe.');
  });

  it('senza tappe non passa tappe né ordine a cerca', async () => {
    const cerca = finta();
    await gestisciAuto(base, cerca, adesso);
    const richiesta = cerca.mock.calls[0][0];
    expect(richiesta).not.toHaveProperty('tappe');
    expect(richiesta).not.toHaveProperty('ordine');
  });
});
