// Accesso: il server è provider OAuth verso i client MCP e delega il login a GitHub.
// Adattato da cloudflare/ai, demos/remote-mcp-github-oauth. Ammette solo gli id numerici in GITHUB_ID_AMMESSI.
import type { AuthRequest, OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import { pagina, paginaConsenso } from './accesso-pagine';
import {
  CANCELLA_STATO, approvaClient, clientApprovato, creaStato, leggiCookie, leggiStato, nuovoCsrf,
} from './accesso-stato';
import type { Ambiente } from './tipi';

export function ammesso(id: number, elenco: string): boolean {
  return elenco.split(',').map((v) => v.trim()).some((v) => /^\d+$/.test(v) && Number(v) === id);
}

type Env = { Bindings: Ambiente & { OAUTH_PROVIDER: OAuthHelpers } };

export const GitHubHandler = new Hono<Env>();

async function versoGitHub(richiesta: AuthRequest, url: string, env: Ambiente, cookie: string[] = []) {
  const stato = await creaStato(richiesta, env.OAUTH_KV);
  const destinazione = new URL('https://github.com/login/oauth/authorize');
  destinazione.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: new URL('/callback', url).href,
    scope: 'read:user',
    state: stato.token,
  }).toString();
  const headers = new Headers({ Location: destinazione.href });
  for (const c of [...cookie, stato.cookie]) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

GitHubHandler.get('/authorize', async (c) => {
  const richiesta = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
  if (!richiesta.clientId) return pagina(400, 'Richiesta non valida', 'Manca l\'identificativo del client.');
  if (await clientApprovato(c.req.raw, richiesta, c.env.COOKIE_ENCRYPTION_KEY)) {
    return versoGitHub(richiesta, c.req.url, c.env);
  }
  const client = await c.env.OAUTH_PROVIDER.lookupClient(richiesta.clientId);
  return paginaConsenso(client, richiesta, nuovoCsrf());
});

GitHubHandler.post('/authorize', async (c) => {
  const modulo = await c.req.formData();
  const csrf = modulo.get('csrf_token');
  if (!csrf || csrf !== leggiCookie(c.req.raw, '__Host-CSRF_TOKEN')) {
    return pagina(400, 'Richiesta non valida', 'La verifica del modulo è fallita: ricomincia dal client.');
  }
  let richiesta: AuthRequest;
  try {
    richiesta = JSON.parse(decodeURIComponent(atob(String(modulo.get('state')))));
    if (!richiesta.clientId) throw new Error();
  } catch {
    return pagina(400, 'Richiesta non valida', 'I dati del modulo non sono leggibili.');
  }
  const approvato = await approvaClient(c.req.raw, richiesta, c.env.COOKIE_ENCRYPTION_KEY);
  return versoGitHub(richiesta, c.req.url, c.env, [approvato]);
});

GitHubHandler.get('/callback', async (c) => {
  const richiesta = await leggiStato(c.req.raw, c.env.OAUTH_KV);
  const codice = c.req.query('code');
  if (!richiesta || !codice) {
    return pagina(400, 'Accesso non completato', 'La richiesta è scaduta o non valida: ricomincia dal client.');
  }

  const scambio = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: c.env.GITHUB_CLIENT_ID,
      client_secret: c.env.GITHUB_CLIENT_SECRET,
      code: codice,
      redirect_uri: new URL('/callback', c.req.url).href,
    }),
  });
  const { access_token } = scambio.ok ? ((await scambio.json()) as { access_token?: string }) : {};
  if (!access_token) return pagina(502, 'Accesso non completato', 'GitHub non ha accettato il codice di accesso.');

  const risposta = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${access_token}`,
      'User-Agent': 'orari-mcp',
    },
  });
  const utente = risposta.ok ? ((await risposta.json()) as { id?: unknown }) : {};
  if (typeof utente.id !== 'number') {
    return pagina(502, 'Accesso non completato', 'GitHub non ha restituito il profilo.');
  }
  if (!ammesso(utente.id, c.env.GITHUB_ID_AMMESSI)) {
    return pagina(403, 'Accesso riservato', 'Questo server è privato.', [CANCELLA_STATO]);
  }

  const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
    request: richiesta,
    userId: String(utente.id),
    scope: richiesta.scope,
    metadata: {},
    props: { githubId: utente.id },
  });
  return new Response(null, { status: 302, headers: { Location: redirectTo, 'Set-Cookie': CANCELLA_STATO } });
});
