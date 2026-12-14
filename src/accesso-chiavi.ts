export const AUDIENCE = 'https://orari.drivingtech.it/mcp';

const PREFISSO = 'CHIAVE_MACCHINA_';
const LUNGHEZZA_MINIMA = 64;

async function impronta(testo: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(testo)));
}

// Niente uscita anticipata: il tempo non dipende da quanti byte coincidono.
function uguali(a: Uint8Array, b: Uint8Array): boolean {
  let differenze = 0;
  for (let i = 0; i < a.length; i++) differenze |= a[i] ^ b[i];
  return differenze === 0;
}

export async function risolviChiaveMacchina(
  token: string,
  env: Record<string, unknown>,
): Promise<{ props: { client: string }; audience: string } | null> {
  const ricevuta = await impronta(token);
  let client: string | null = null;
  for (const [nome, chiave] of Object.entries(env)) {
    if (!nome.startsWith(PREFISSO) || typeof chiave !== 'string' || chiave.length < LUNGHEZZA_MINIMA) continue;
    if (uguali(ricevuta, await impronta(chiave))) client = nome.slice(PREFISSO.length).toLowerCase();
  }
  return client === null ? null : { props: { client }, audience: AUDIENCE };
}
