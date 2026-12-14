import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpAgent } from 'agents/mcp';
import { version } from '../package.json';
import { cercaItinerari } from './orari';
import { gestisciItinerari, schemaItinerari } from './strumento';
import type { Ambiente } from './tipi';

export class OrariMCP extends McpAgent<Ambiente> {
  server = new McpServer({ name: 'orari', version });

  async init() {
    this.server.registerTool(
      'itinerari',
      {
        description:
          "Itinerari coi mezzi pubblici, con linee e orari veri. Riporta il testo così com'è: non aggiungere linee, fermate o orari che non ci sono.",
        inputSchema: schemaItinerari.shape,
      },
      async (input) => {
        const { structuredContent, ...esito } = await gestisciItinerari(input, (r) => cercaItinerari(r, this.env));
        // Lo spread dà all'interfaccia la firma a indice che il tipo dell'SDK richiede.
        return structuredContent ? { ...esito, structuredContent: { ...structuredContent } } : esito;
      },
    );
  }
}
