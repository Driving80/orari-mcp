import { OAuthProvider } from '@cloudflare/workers-oauth-provider';
import { GitHubHandler } from './accesso';
import { opzioniAccesso } from './accesso-opzioni';
import { Contatori } from './contatori-do';
import { OrariMCP } from './server';

export { OrariMCP, Contatori };

export default new OAuthProvider({
  apiRoute: '/mcp',
  apiHandler: OrariMCP.serve('/mcp'),
  defaultHandler: GitHubHandler,
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  // Richiesto da workers-oauth-provider 1.x: il dominio è quello della rotta in wrangler.toml.
  resourceMetadata: {
    resource: 'https://orari.drivingtech.it/mcp',
    authorization_servers: ['https://orari.drivingtech.it'],
  },
  ...opzioniAccesso,
});
