import { describe, expect, it } from 'vitest';
import { opzioniAccesso } from '../src/accesso-opzioni';

const chiave = 'a'.repeat(64);
const env = { CHIAVE_MACCHINA_KITT: chiave };

describe('opzioniAccesso', () => {
  it('il rinnovo scade dopo 90 giorni di inattività', () => {
    expect(opzioniAccesso.refreshTokenIdleTTL).toBe(7_776_000);
  });

  it('accetta la chiave di un harness di casa', async () => {
    expect(await opzioniAccesso.resolveExternalToken({ token: chiave, env })).toEqual({
      props: { client: 'kitt' },
      audience: 'https://orari.drivingtech.it/mcp',
    });
  });

  it('rifiuta una chiave sbagliata', async () => {
    expect(await opzioniAccesso.resolveExternalToken({ token: 'b'.repeat(64), env })).toBeNull();
  });
});
