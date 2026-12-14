// Opzioni del provider OAuth per i client di casa. Senza import Workers, così si provano in Node.
import { risolviChiaveMacchina } from './accesso-chiavi';

export const opzioniAccesso = {
  // 90 giorni di inattività: ogni rinnovo sposta la scadenza.
  refreshTokenIdleTTL: 7_776_000,
  // Chiamata solo per i token che il provider non ha nel proprio KV.
  resolveExternalToken: ({ token, env }: { token: string; env: unknown }) =>
    risolviChiaveMacchina(token, env as Record<string, unknown>),
};
