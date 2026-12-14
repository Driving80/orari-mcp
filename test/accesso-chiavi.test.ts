import { describe, expect, it } from 'vitest';
import { AUDIENCE, risolviChiaveMacchina } from '../src/accesso-chiavi';

const KITT = 'a1'.repeat(32);
const ACCURETTA = 'b2'.repeat(32);
const env = { CHIAVE_MACCHINA_KITT: KITT };

describe('risolviChiaveMacchina', () => {
  it('riconosce la chiave giusta', async () => {
    expect(AUDIENCE).toBe('https://orari.drivingtech.it/mcp');
    expect(await risolviChiaveMacchina(KITT, env)).toEqual({ props: { client: 'kitt' }, audience: AUDIENCE });
  });

  it('rifiuta chiave sbagliata o di lunghezza diversa', async () => {
    expect(await risolviChiaveMacchina(ACCURETTA, env)).toBeNull();
    expect(await risolviChiaveMacchina(KITT.slice(1), env)).toBeNull();
    expect(await risolviChiaveMacchina(KITT + 'a', env)).toBeNull();
    expect(await risolviChiaveMacchina('', env)).toBeNull();
  });

  it('rifiuta con env vuoto', async () => {
    expect(await risolviChiaveMacchina(KITT, {})).toBeNull();
  });

  it('ignora variabili corte, non stringa o con altro nome', async () => {
    const corta = 'c'.repeat(63);
    expect(await risolviChiaveMacchina(corta, { CHIAVE_MACCHINA_KITT: corta })).toBeNull();
    expect(await risolviChiaveMacchina(KITT, { CHIAVE_MACCHINA_KITT: 42 })).toBeNull();
    expect(await risolviChiaveMacchina(KITT, { ALTRA_CHIAVE: KITT })).toBeNull();
  });

  it('riconosce la seconda di due chiavi', async () => {
    const due = { ...env, CHIAVE_MACCHINA_ACCURETTA: ACCURETTA };
    expect(await risolviChiaveMacchina(ACCURETTA, due)).toEqual({ props: { client: 'accuretta' }, audience: AUDIENCE });
  });
});
