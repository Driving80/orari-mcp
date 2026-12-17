# orari-mcp

Server MCP remoto (Cloudflare Worker) per muoversi: percorsi coi mezzi pubblici, percorsi in auto e parcheggi.

Endpoint: `https://orari.drivingtech.it/mcp`

## Strumenti

| strumento | cosa dà | fonte |
|---|---|---|
| `itinerari` | itinerari coi mezzi pubblici, con linee, fermate e orari | Google Routes API, riserva [Transitous](https://transitous.org) |
| `percorso_auto` | percorso in auto col traffico, pedaggi, avvisi ZTL; con un orario il traffico previsto a quell'ora, l'ora di partenza più tarda per arrivare in tempo o l'arrivo stimato; l'alternativa solo se è un'altra strada; fino a 9 tappe con sosta, anche nell'ordine migliore | Google Routes API |
| `parcheggi` | parcheggi entro 2 km da un luogo, con distanza e indirizzo (nel testo da ascoltare solo via e civico, e una volta sola) | Google Places API |

In Claude Code, col plugin `viaggi`, gli ultimi due si chiamano `mcp__plugin_viaggi_orari__percorso_auto` e
`mcp__plugin_viaggi_orari__parcheggi`.

«Parti entro» lascia un margine: l'ora più tarda calcolata sul traffico previsto, anticipata di max(5 minuti, un
quarto della durata), arrotondato in su. Esempio: per arrivare a Fiumicino alle 08:30 con 16 minuti di viaggio si
dice «parti entro le 08:09» (il JSON porta `margine_min: 5`). Se col margine la partenza è già passata, «devi
partire subito».

Il link di Google Maps con un orario futuro (`partenza` o `arrivo_entro`) apre Maps già su «Parti alle» o «Arriva
entro» quell'ora, con la forchetta di Google. Usa il segmento `data=` degli URL di Maps, che Google non documenta e
può cambiare senza avviso: se il link smette di aprire l'orario, si torna al formato `?api=1`. Senza orario, o con `evita`, il link apre il
percorso partendo adesso. L'ora del link è quella scritta nell'orario chiesto: va mandata con l'offset del luogo
(`+01:00` a Roma d'inverno), non in UTC.

I luoghi (`origine`, `destinazione`, `vicino_a`, il `luogo` di una tappa) sono coordinate `{lat, lon}` o un testo da cercare. Le coordinate
scritte dentro un testo, come `"{\"lat\":41.86,\"lon\":12.44}"` o `"41.86, 12.44"`, valgono come coordinate:
l'app Claude a volte manda così la posizione del telefono.

Dati Transitous: [transitous.org/sources](https://transitous.org/sources/).

## Tappe

`percorso_auto` accetta `tappe`, da 1 a 9, ognuna `{ luogo, sosta_min? }` (sosta in minuti da 0 a 480, predefinita
0), e `ordine`: `fisso` (predefinito, l'ordine chiesto) o `migliore` (lo sceglie Google). Le tappe non vanno insieme
a `confronta_partenze`.

- Una chiamata a Google per il giro intero e, in parallelo, una per ogni tratto che comincia dopo una sosta, col
  traffico previsto all'ora di ripartenza. Se una di queste fallisce, per quel tratto resta la stima del giro intero
  e il testo lo dice («Dopo la sosta a … il traffico è stimato all'ora di partenza.»).
- Con `arrivo_entro`, due giri al massimo: la partenza detta è arrivo − guida − soste, anticipata del margine
  calcolato sulla sola guida; gli orari tappa per tappa partono da lì. L'ordine migliore si decide al primo giro.
- Il testo dice riassunto, arrivo a ogni tappa e ripartenza dopo una sosta, avvisi (ZTL e vignetta per ogni tappa),
  pedaggio e link. Il link porta le tappe in `waypoints`, nell'ordine usato, senza orario.
- Il JSON aggiunge `tappe` (nell'ordine usato, con `indice_chiesto` da 1, arrivo, sosta, ripartenza, guida e
  distanza del tratto che arriva alla tappa), `guida_min`, `soste_min`, `arrivo_finale_iso` e, con l'ordine
  migliore, `ordine_migliore` (falso se l'ordine chiesto era già il migliore).
- Senza `partenza` né `arrivo_entro` gli orari sono nell'ora di Roma.

Esempi (risposte dei test di ricomposizione, con durate di prova):

```json
{ "origine": "Roma Termini", "destinazione": "Vaticano, Roma",
  "tappe": [{ "luogo": "Colosseo, Roma", "sosta_min": 60 }, { "luogo": "Trastevere, Roma" }] }
```

```text
Due tappe. In auto 38 minuti col traffico previsto, più un'ora di sosta.
Arrivi: Colosseo alle 08:10, riparti alle 09:10; Trastevere alle 09:30; Vaticano alle 09:38.
```

Con `"arrivo_entro": "2026-12-18T12:00:00+01:00"` la prima riga diventa «Per arrivare alle 12:00 parti entro le
10:12: in auto 38 minuti col traffico previsto, più un'ora di sosta.»; con tre tappe A, B, C e `"ordine":
"migliore"`, «Tre tappe, ordine migliore: C, A, B. In auto 26 minuti col traffico previsto.».

## Accesso

I client MCP entrano con OAuth (login GitHub, solo gli account ammessi). Il rinnovo scade dopo 90 giorni di inattività.

Gli harness di casa, che non aprono un browser, usano una **chiave macchina**:

```sh
scripts/nuova-chiave-macchina.sh kitt
```

Lo script carica la chiave come secret `CHIAVE_MACCHINA_KITT` del Worker e salva l'header in
`~/.pi-secrets-vault/orari-mcp/kitt.header`, senza stamparla. Una chiave per client. Per revocarla:
`npx wrangler secret delete CHIAVE_MACCHINA_KITT`.

## Configurazione degli harness

La chiave è il valore dopo `Bearer ` nel file `.header`. Nei casi sotto sta nella variabile d'ambiente
`ORARI_MCP_CHIAVE`, mai nei file di configurazione.

Claude Code (con OAuth basta omettere `--header`; con la chiave, l'header finisce nella configurazione locale):

```sh
claude mcp add --transport http orari https://orari.drivingtech.it/mcp \
  --header "$(cat ~/.pi-secrets-vault/orari-mcp/kitt.header)"
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.orari]
url = "https://orari.drivingtech.it/mcp"
bearer_token_env_var = "ORARI_MCP_CHIAVE"
```

OpenCode (`opencode.json`; nelle versioni con la chiave `mcp.servers` la voce va lì dentro):

```json
{
  "mcp": {
    "orari": {
      "type": "remote",
      "url": "https://orari.drivingtech.it/mcp",
      "oauth": false,
      "headers": { "Authorization": "Bearer {env:ORARI_MCP_CHIAVE}" }
    }
  }
}
```

## Tetti giornalieri

Contati per giorno UTC in un Durable Object, per limitare la spesa verso Google.

| fascia | richieste al giorno | cosa conta |
|---|---|---|
| `routes_pro` | 150 | 1 per percorso in auto, più 4 per il confronto delle partenze e 2 per l'orario di arrivo; con le tappe 1 per il giro più 1 per ogni tratto dopo una sosta, il doppio con l'orario di arrivo (al massimo 20), chiesti tutti prima di chiamare |
| `places` | 100 | 2 per i parcheggi vicino a un luogo scritto, 1 vicino a coordinate |

Il pedaggio viene dagli avvisi di Google sul percorso: si dice se c'è, non quanto costa (in Italia Google non dà il prezzo). Google segnala come pedaggio anche l'ingresso in una ZTL: il servizio dice «C'è un pedaggio.» solo quando Google indica anche un tratto in autostrada; altrimenti dice «Il percorso entra in una zona a pagamento o a traffico limitato: controlla permessi e orari.», taciuto se c'è già l'avviso ZTL della destinazione. Con le tappe la regola vale per ogni chiamata a Google (il giro intero e ogni tratto dopo una sosta): basta una chiamata col pedaggio e l'autostrada insieme; l'avviso di zona a pagamento esce una volta sola, taciuto se c'è l'avviso ZTL di una tappa o della destinazione. La fascia `routes_enterprise` resta nel contratto ma non si usa.

## Estratto ZTL

`src/avvisi/ztl-italia.json` è un estratto delle zone a traffico limitato italiane di OpenStreetMap,
© OpenStreetMap contributors, licenza [ODbL](https://opendatacommons.org/licenses/odbl/)
(vedi `src/avvisi/ztl-italia.LICENSE.md`). Si rigenera con:

```sh
node scripts/aggiorna-ztl.mjs
```

## Sviluppo

```sh
npm install
npm test
npm run tipi
```

Codice con licenza MIT.
