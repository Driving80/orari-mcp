// Stato OAuth fra /authorize e /callback e cookie del consenso (dal template workers-oauth-utils).
import type { AuthRequest } from '@cloudflare/workers-oauth-provider';

const ATTRIBUTI = 'HttpOnly; Secure; Path=/; SameSite=Lax';
const DURATA_S = 600;
export const CANCELLA_STATO = `__Host-CONSENTED_STATE=; ${ATTRIBUTI}; Max-Age=0`;

const esadecimale = (dati: ArrayBuffer) =>
  [...new Uint8Array(dati)].map((b) => b.toString(16).padStart(2, '0')).join('');
const impronta = async (testo: string) =>
  esadecimale(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(testo)));

export function leggiCookie(richiesta: Request, nome: string): string | null {
  for (const parte of (richiesta.headers.get('Cookie') ?? '').split(';')) {
    const c = parte.trim();
    if (c.startsWith(nome + '=')) return c.slice(nome.length + 1);
  }
  return null;
}

export function nuovoCsrf(): { token: string; cookie: string } {
  const token = crypto.randomUUID();
  return { token, cookie: `__Host-CSRF_TOKEN=${token}; ${ATTRIBUTI}; Max-Age=${DURATA_S}` };
}

// Lo stato sta in KV; il cookie ne porta l'impronta e lo lega al browser che ha dato il consenso.
export async function creaStato(richiesta: AuthRequest, kv: KVNamespace) {
  const token = crypto.randomUUID();
  await kv.put(`oauth:state:${token}`, JSON.stringify(richiesta), { expirationTtl: DURATA_S });
  return { token, cookie: `__Host-CONSENTED_STATE=${await impronta(token)}; ${ATTRIBUTI}; Max-Age=${DURATA_S}` };
}

export async function leggiStato(richiesta: Request, kv: KVNamespace): Promise<AuthRequest | null> {
  const token = new URL(richiesta.url).searchParams.get('state');
  if (!token || leggiCookie(richiesta, '__Host-CONSENTED_STATE') !== (await impronta(token))) return null;
  const salvato = await kv.get(`oauth:state:${token}`);
  if (!salvato) return null;
  await kv.delete(`oauth:state:${token}`); // monouso
  return JSON.parse(salvato) as AuthRequest;
}

// Il consenso vale per la coppia client + redirect URI, firmata con HMAC.
const COOKIE_APPROVATI = '__Host-APPROVED_CLIENTS';
const voce = (r: AuthRequest) => JSON.stringify([r.clientId, r.redirectUri]);

const chiave = (segreto: string) =>
  crypto.subtle.importKey('raw', new TextEncoder().encode(segreto), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

async function approvati(richiesta: Request, segreto: string): Promise<string[]> {
  const [firma, dati] = (leggiCookie(richiesta, COOKIE_APPROVATI) ?? '').split('.');
  if (!firma || !dati || !/^([0-9a-f]{2})+$/.test(firma)) return [];
  const byte = new Uint8Array(firma.match(/../g)!.map((h) => parseInt(h, 16)));
  const valida = await crypto.subtle.verify('HMAC', await chiave(segreto), byte, new TextEncoder().encode(dati));
  return valida ? (JSON.parse(decodeURIComponent(atob(dati))) as string[]) : [];
}

export async function clientApprovato(richiesta: Request, oauth: AuthRequest, segreto: string): Promise<boolean> {
  return (await approvati(richiesta, segreto)).includes(voce(oauth));
}

export async function approvaClient(richiesta: Request, oauth: AuthRequest, segreto: string): Promise<string> {
  const elenco = new Set([...(await approvati(richiesta, segreto)), voce(oauth)]);
  const dati = btoa(encodeURIComponent(JSON.stringify([...elenco])));
  const firma = esadecimale(
    await crypto.subtle.sign('HMAC', await chiave(segreto), new TextEncoder().encode(dati)),
  );
  return `${COOKIE_APPROVATI}=${firma}.${dati}; ${ATTRIBUTI}; Max-Age=2592000`;
}
