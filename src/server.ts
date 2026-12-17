import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpAgent } from 'agents/mcp';
import { version } from '../package.json';
import { cercaPercorsoAuto } from './auto/regia';
import { gestisciAuto, schemaAuto } from './auto/strumento';
import { consumaDa } from './contatori';
import { cercaItinerari } from './orari';
import { cercaParcheggiRisposta } from './parcheggi/regia';
import { gestisciParcheggi, schemaParcheggi } from './parcheggi/strumento';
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
    this.server.registerTool(
      'percorso_auto',
      {
        description:
          "Percorso in auto col traffico, anche con tappe e soste (fino a 9), con confronto fra percorsi, pedaggi e avvisi ZTL. Riporta il testo così com'è: non aggiungere strade, tempi o avvisi che non ci sono.",
        inputSchema: schemaAuto.shape,
      },
      async (input) => {
        const { structuredContent, ...esito } = await gestisciAuto(input, (r) =>
          cercaPercorsoAuto(r, this.env, consumaDa(this.env)),
        );
        return structuredContent ? { ...esito, structuredContent: { ...structuredContent } } : esito;
      },
    );
    this.server.registerTool(
      'parcheggi',
      {
        description: "Parcheggi vicino a un luogo, con distanza e indirizzo. Riporta il testo così com'è.",
        inputSchema: schemaParcheggi.shape,
      },
      async (input) => {
        const { structuredContent, ...esito } = await gestisciParcheggi(input, (r) =>
          cercaParcheggiRisposta(r, this.env, consumaDa(this.env)),
        );
        return structuredContent ? { ...esito, structuredContent: { ...structuredContent } } : esito;
      },
    );
  }
}
