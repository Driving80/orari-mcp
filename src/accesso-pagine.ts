// Pagine HTML dell'accesso. Ogni valore che arriva dal client passa da pulisci().
import type { AuthRequest, ClientInfo } from '@cloudflare/workers-oauth-provider';

const pulisci = (testo: string) =>
  testo.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function html(stato: number, titolo: string, corpo: string, cookie: string[]): Response {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
  });
  for (const c of cookie) headers.append('Set-Cookie', c);
  return new Response(
    `<!doctype html><html lang="it"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${titolo}</title>` +
      `<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem}` +
      `code{word-break:break-all}button{padding:.6rem 1.4rem;font-size:1rem}</style></head>` +
      `<body><h1>${titolo}</h1>${corpo}</body></html>`,
    { status: stato, headers },
  );
}

export function pagina(stato: number, titolo: string, testo: string, cookie: string[] = []): Response {
  return html(stato, titolo, `<p>${testo}</p>`, cookie);
}

export function paginaConsenso(
  client: ClientInfo | null,
  richiesta: AuthRequest,
  csrf: { token: string; cookie: string },
): Response {
  const nome = pulisci(client?.clientName || 'Client MCP sconosciuto');
  const dati = btoa(encodeURIComponent(JSON.stringify(richiesta)));
  return html(
    200,
    'Richiesta di accesso',
    `<p><strong>${nome}</strong> chiede di usare il server degli orari.</p>` +
      `<p>Dopo il login verrai rimandato a: <code>${pulisci(richiesta.redirectUri)}</code></p>` +
      `<p>Autorizza solo se hai avviato tu questo collegamento.</p>` +
      `<form method="post" action="/authorize">` +
      `<input type="hidden" name="csrf_token" value="${csrf.token}">` +
      `<input type="hidden" name="state" value="${dati}">` +
      `<button type="submit">Autorizza e accedi con GitHub</button></form>`,
    [csrf.cookie],
  );
}
