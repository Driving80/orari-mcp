import { describe, expect, it, vi } from 'vitest';
import { consumaDa, Registro } from '../src/contatori';
import type { Ambiente } from '../src/tipi';

const nuovo = () => {
  const dati = new Map<string, number>();
  const registro = new Registro({
    get: async (k) => dati.get(k),
    put: async (k, v) => { dati.set(k, v); },
  });
  return { dati, registro };
};
const G = '2026-12-15';

describe('Registro', () => {
  it('passano 150 Pro, la 151ª no', async () => {
    const { dati, registro } = nuovo();
    for (let i = 0; i < 150; i++) expect(await registro.consuma('routes_pro', 1, G)).toBe(true);
    expect(await registro.consuma('routes_pro', 1, G)).toBe(false);
    expect(dati.get(`${G}:routes_pro`)).toBe(150);
  });

  it('oltre il tetto non conta', async () => {
    const { dati, registro } = nuovo();
    await registro.consuma('routes_pro', 148, G);
    expect(await registro.consuma('routes_pro', 4, G)).toBe(false);
    expect(dati.get(`${G}:routes_pro`)).toBe(148);
  });

  it('il giorno nuovo riparte da zero', async () => {
    const { dati, registro } = nuovo();
    await registro.consuma('places', 100, G);
    expect(await registro.consuma('places', 1, '2026-12-16')).toBe(true);
    expect(dati.get('2026-12-16:places')).toBe(1);
  });

  it('le fasce sono indipendenti', async () => {
    const { registro } = nuovo();
    await registro.consuma('routes_enterprise', 30, G);
    expect(await registro.consuma('routes_enterprise', 1, G)).toBe(false);
    expect(await registro.consuma('routes_pro', 1, G)).toBe(true);
    expect(await registro.consuma('places', 1, G)).toBe(true);
  });
});

describe('consumaDa', () => {
  it("usa l'istanza globale e il giorno UTC di adesso", async () => {
    const consuma = vi.fn(async () => false);
    const idFromName = vi.fn((nome: string) => `id-${nome}`);
    const get = vi.fn(() => ({ consuma }));
    const env = { CONTATORI: { idFromName, get } as unknown as Ambiente['CONTATORI'] };
    // 00:30 a +01:00 è ancora il 15 in UTC
    const conta = consumaDa(env, () => new Date('2026-12-16T00:30:00+01:00'));
    expect(await conta('places', 2)).toBe(false);
    expect(idFromName).toHaveBeenCalledWith('globale');
    expect(get).toHaveBeenCalledWith('id-globale');
    expect(consuma).toHaveBeenCalledWith('places', 2, '2026-12-15');
  });
});
