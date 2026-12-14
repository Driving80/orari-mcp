import { version } from '../package.json';
import { attribuzione, formatta, linkMaps } from './formato';
import { cercaGoogle } from './fonti/google';
import { cercaTransitous } from './fonti/transitous';
import { distanzaKm } from './geo';
import { ordina } from './ordina';
import type { Ambiente, EsitoFonte, Fetch, Fonte, Richiesta, RispostaOrari } from './tipi';

const TEMPO_FONTE_MS = 10_000;
const USER_AGENT = `orari-mcp/${version} (+https://drivingtech.it)`;

/** Una fonte, con il suo limite di tempo complessivo e la sua riga di log. */
async function interroga(fonte: Fonte, chiama: () => Promise<EsitoFonte>): Promise<EsitoFonte> {
  const inizio = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fallito = (motivo: 'server' | 'tempo', dettaglio: string): EsitoFonte =>
    ({ ok: false, fonte, motivo, dettaglio });
  const scadenza = new Promise<EsitoFonte>((fatto) => {
    timer = setTimeout(() => fatto(fallito('tempo', 'tempo scaduto')), TEMPO_FONTE_MS);
  });
  const esito = await Promise.race([
    chiama().catch(() => fallito('server', 'risposta illeggibile')),
    scadenza,
  ]);
  clearTimeout(timer);
  // Nei log mai coordinate, destinazioni o testi.
  console.log(JSON.stringify({ fonte, esito: esito.ok ? 'ok' : esito.motivo, ms: Date.now() - inizio }));
  return esito;
}

export async function cercaItinerari(
  r: Richiesta,
  env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>,
  fetchFn: Fetch = fetch,
): Promise<RispostaOrari> {
  const google = () => interroga('google', () => cercaGoogle(r, env.GOOGLE_MAPS_KEY, fetchFn));
  const transitous = () => interroga('transitous', () => cercaTransitous(r, USER_AGENT, fetchFn));

  let esito = r.fonte === 'transitous' ? await transitous() : await google();
  const googleInQuota = !esito.ok && esito.fonte === 'google' && esito.motivo === 'quota';
  if (r.fonte === 'auto' && !esito.ok && esito.motivo !== 'configurazione') esito = await transitous();

  const link_maps = linkMaps(r.origine, r.destinazione);
  const componi = (senzaTesto: Omit<RispostaOrari, 'testo' | 'link_maps' | 'attribuzione'>): RispostaOrari => {
    const risposta = { ...senzaTesto, link_maps, attribuzione: attribuzione(senzaTesto.fonte) };
    return { ...risposta, testo: formatta(risposta) };
  };

  if (!esito.ok) {
    // Dopo una riserva la configurazione sbagliata di Transitous è un fallimento come gli altri.
    const daConfigurare = esito.motivo === 'configurazione' && (r.fonte !== 'auto' || esito.fonte === 'google');
    const avviso = daConfigurare
      ? `Servizio orari: ${esito.dettaglio}`
      : googleInQuota ? 'Servizio orari al limite per oggi' : 'Nessun mezzo trovato';
    return componi({
      fonte: null, tempo_reale: 'ignoto', fuso: null, destinazione: null, itinerari: [], avvisi: [avviso],
    });
  }

  const destinazione = { ...esito.destinazione };
  const avvisi: string[] = [];
  if (typeof r.origine !== 'string' && destinazione.coordinate) {
    destinazione.distanza_km = Math.round(distanzaKm(r.origine, destinazione.coordinate));
    if (destinazione.distanza_km > 50) {
      avvisi.push(`Attenzione: la destinazione trovata è a ${destinazione.distanza_km} km da te.`);
    }
  }
  return componi({
    fonte: esito.fonte, tempo_reale: esito.tempo_reale, fuso: esito.fuso,
    destinazione, itinerari: ordina(esito.itinerari), avvisi,
  });
}
