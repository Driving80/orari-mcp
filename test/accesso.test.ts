import { afterEach, describe, expect, it, vi } from 'vitest';
import { ammesso, GitHubHandler } from '../src/accesso';

const BASE = 'https://orari.example';
const richiesta = {
  responseType: 'code', clientId: 'cliente-1', redirectUri: 'https://claude.ai/cb',
  scope: ['orari'], state: 'stato-del-client',
};

function ambiente(elenco: string) {
  const kv = new Map<string, string>();
  const completeAuthorization = vi.fn(async (_opzioni: any) => ({ redirectTo: 'https://claude.ai/cb?code=ok' }));
  return {
    completeAuthorization,
    kv,
    env: {
      GITHUB_CLIENT_ID: 'id-finto', GITHUB_CLIENT_SECRET: 'segreto-finto',
      GITHUB_ID_AMMESSI: elenco, COOKIE_ENCRYPTION_KEY: 'chiave-finta',
      OAUTH_KV: {
        get: async (k: string) => kv.get(k) ?? null,
        put: async (k: string, v: string) => { kv.set(k, v); },
        delete: async (k: string) => { kv.delete(k); },
      },
      OAUTH_PROVIDER: {
        parseAuthRequest: async () => richiesta,
        lookupClient: async () => ({ clientId: 'cliente-1', clientName: 'Claude <b>', redirectUris: [richiesta.redirectUri] }),
        completeAuthorization,
      },
    },
  };
}

function githubFinto(id: number) {
  const finto = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const u = String(url);
    if (u === 'https://github.com/login/oauth/access_token') return Response.json({ access_token: 'gettone' });
    if (u === 'https://api.github.com/user') return Response.json({ id, login: 'qualcuno' });
    throw new Error('chiamata inattesa: ' + u);
  });
  vi.stubGlobal('fetch', finto);
  return finto;
}

const coppie = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

// Percorre GET e POST /authorize e restituisce state e cookie da portare a /callback.
async function consenso(env: object) {
  const pagina = await GitHubHandler.request(BASE + '/authorize', {}, env);
  const html = await pagina.text();
  const campo = (nome: string) => new RegExp('name="' + nome + '" value="([^"]*)"').exec(html)![1]!;
  const invio = await GitHubHandler.request(BASE + '/authorize', {
    method: 'POST',
    headers: { Cookie: coppie(pagina), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: campo('csrf_token'), state: campo('state') }).toString(),
  }, env);
  const state = new URL(invio.headers.get('location')!).searchParams.get('state')!;
  return { pagina, html, invio, state, cookie: coppie(invio) };
}

const ritorno = (env: object, state: string, cookie: string) =>
  GitHubHandler.request(BASE + '/callback?code=abc&state=' + state, { headers: { Cookie: cookie } }, env);

afterEach(() => vi.unstubAllGlobals());

describe('ammesso', () => {
  it('riconosce un id in elenco, spazi tollerati', () => {
    expect(ammesso(123, '123,456')).toBe(true);
    expect(ammesso(456, ' 123 , 456 ')).toBe(true);
  });
  it('rifiuta id assenti, parziali, elenco vuoto o voci non numeriche', () => {
    expect(ammesso(12, '123')).toBe(false);
    expect(ammesso(123, '')).toBe(false);
    expect(ammesso(0, '')).toBe(false);
    expect(ammesso(123, '123abc')).toBe(false);
  });
});

describe('/authorize', () => {
  it('mostra il consenso in italiano e poi manda a GitHub', async () => {
    const { env } = ambiente('123');
    const { pagina, html, invio } = await consenso(env);
    expect(pagina.status).toBe(200);
    expect(html).toContain('Claude &#60;b&#62;');
    expect(html).toContain('https://claude.ai/cb');
    expect(html).toContain('Autorizza');
    expect(invio.status).toBe(302);
    expect(invio.headers.get('location')).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?/);
    expect(invio.headers.getSetCookie()).toHaveLength(2);
  });
  it('salta il consenso per un client già approvato', async () => {
    const { env } = ambiente('123');
    const { invio } = await consenso(env);
    const r = await GitHubHandler.request(BASE + '/authorize', { headers: { Cookie: coppie(invio) } }, env);
    expect(r.status).toBe(302);
  });
  it('rifiuta un invio senza il token CSRF', async () => {
    const { env, kv } = ambiente('123');
    const r = await GitHubHandler.request(BASE + '/authorize', { method: 'POST', body: new URLSearchParams({ state: 'x' }) }, env);
    expect(r.status).toBe(400);
    expect(kv.size).toBe(0);
  });
});

describe('/callback', () => {
  it('rifiuta chi non è ammesso', async () => {
    githubFinto(999);
    const { env, completeAuthorization } = ambiente('123');
    const { state, cookie } = await consenso(env);
    const r = await ritorno(env, state, cookie);
    expect(r.status).toBe(403);
    expect(await r.text()).toContain('Accesso riservato');
    expect(completeAuthorization).not.toHaveBeenCalled();
  });
  it('ammette il proprietario, una volta sola per state', async () => {
    githubFinto(123);
    const { env, completeAuthorization } = ambiente('123');
    const { state, cookie } = await consenso(env);
    const r = await ritorno(env, state, cookie);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('https://claude.ai/cb?code=ok');
    expect(completeAuthorization).toHaveBeenCalledTimes(1);
    expect(completeAuthorization.mock.calls[0]![0]).toMatchObject({ userId: '123', props: { githubId: 123 } });
    expect((await ritorno(env, state, cookie)).status).toBe(400);
  });
  it('rifiuta uno state non legato a questo browser, senza chiamare GitHub', async () => {
    const rete = githubFinto(123);
    const { env, completeAuthorization } = ambiente('123');
    const { state } = await consenso(env);
    expect((await ritorno(env, state, '')).status).toBe(400);
    expect(rete).not.toHaveBeenCalled();
    expect(completeAuthorization).not.toHaveBeenCalled();
  });
});
