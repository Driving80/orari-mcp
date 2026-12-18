import { version } from '../../package.json';
import { avvisiDestinazione } from '../avvisi/avvisi';
import { cercaAuto } from '../fonti/google-auto';
import { durataAuto } from '../fonti/google-durata';
import { luogoDestinazione } from '../fonti/transitous-luogo';
import { distanzaKm } from '../geo';
import type { Ambiente, Coordinate, Fetch } from '../tipi';
import { calcolaGiro } from './calcolo-giro';
import { attribuzioneAuto, formattaAuto, linkMapsAuto, quandoLink } from './formato';
import { cercaGiroAuto } from './giro';
import { conMargine } from './margine';
import { partenzaPerArrivo, scansionaPartenze } from './partenze';
import { AVVISO_A_PAGAMENTO, DISTANZA_CONTROLLO_KM, PARTENZE_SCANSIONE_MIN } from './tipi';
import type { Consuma, DurataA, LuogoAvvisi, RichiestaAuto, RispostaAuto } from './tipi';

const USER_AGENT = `orari-mcp/${version} (+https://drivingtech.it)`;
const AL_LIMITE = 'Servizio orari al limite per oggi';
const CHIAMATE_PER_ARRIVO = 2;

/** ZTL e vignetta, solo se il punto della destinazione è preciso e coincide con l'arrivo di Google. */
async function avvisiArrivo(r: RichiestaAuto, arrivo: Coordinate | undefined, fetchFn: Fetch): Promise<string[]> {
  if (!arrivo) return [];
  const luogo: LuogoAvvisi | null = typeof r.destinazione === 'string'
    ? await luogoDestinazione(
      r.destinazione, typeof r.origine === 'string' ? undefined : r.origine, USER_AGENT, fetchFn)
    : { punto: r.destinazione, preciso: true };
  if (!luogo?.preciso || distanzaKm(luogo.punto, arrivo) >= DISTANZA_CONTROLLO_KM) return [];
  return avvisiDestinazione(luogo);
}

export async function cercaPercorsoAuto(
  r: RichiestaAuto, env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>, consuma: Consuma,
  fetchFn: Fetch = fetch, adesso: () => Date = () => new Date(),
): Promise<RispostaAuto> {
  if (r.tappe?.length) return cercaGiroAuto(r, env, consuma, fetchFn, adesso, calcolaGiro);
  const orarioFuturo = r.partenza !== undefined && Date.parse(r.partenza) > adesso().getTime();
  const risposta: Omit<RispostaAuto, 'testo'> = {
    percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: false,
    orario_futuro: orarioFuturo,
    ...(orarioFuturo ? { partenza_iso: r.partenza } : {}),
    link_maps: linkMapsAuto(r.origine, r.destinazione, r.evita, quandoLink(r, adesso())), attribuzione: attribuzioneAuto(false),
  };
  const componi = (): RispostaAuto => ({ ...risposta, testo: formattaAuto(risposta) });

  if (!(await consuma('routes_pro', 1))) {
    risposta.avvisi.push(AL_LIMITE);
    return componi();
  }
  const inizio = Date.now();
  // Senza TOLLS: in Italia tollInfo torna vuoto; il pedaggio si legge dagli avvisi di Google.
  // Google rifiuta un departureTime passato: una partenza non futura vale «adesso», quindi si chiede senza.
  const esito = await cercaAuto(
    orarioFuturo ? r : { ...r, partenza: undefined }, env.GOOGLE_MAPS_KEY, { pedaggi: false }, fetchFn);
  // Nei log mai luoghi, coordinate o testi.
  console.log(JSON.stringify({ fonte: 'google-auto', esito: esito.ok ? 'ok' : esito.motivo, ms: Date.now() - inizio }));
  if (!esito.ok) {
    if (esito.motivo === 'quota') risposta.avvisi.push(AL_LIMITE);
    if (esito.motivo === 'configurazione') risposta.avvisi.push(`Servizio orari: ${esito.dettaglio}`);
    if (esito.motivo === 'server' || esito.motivo === 'tempo') risposta.avvisi.push('Servizio orari non disponibile');
    return componi();
  }

  // Google parla di pedaggio anche per le ZTL in città: è vero solo se c'è anche l'avviso autostrada.
  const conAvvisoPedaggio = (w: string[]) => w.some((a) => /pedagg|toll/i.test(a));
  const conAutostrada = (w: string[]) => w.some((a) => /autostrad|highway|motorway/i.test(a));
  risposta.percorsi = esito.percorsi.map((p) =>
    ({ ...p, pedaggio: { presente: conAvvisoPedaggio(p.avvisi_google) && conAutostrada(p.avvisi_google) } }));
  risposta.pedaggi_controllati = true;
  risposta.avvisi = await avvisiArrivo(r, esito.arrivo, fetchFn);
  risposta.attribuzione = attribuzioneAuto(risposta.avvisi.some((a) => a.includes('ZTL')));
  const primo = risposta.percorsi[0]!.avvisi_google;
  if (conAvvisoPedaggio(primo) && !conAutostrada(primo) && !risposta.avvisi.some((a) => a.includes('ZTL'))) {
    risposta.avvisi.push(AVVISO_A_PAGAMENTO);
  }

  const durataAdesso = risposta.percorsi[0]!.durata_min;
  const durataA: DurataA = (iso) =>
    durataAuto(r.origine, r.destinazione, iso, r.evita, env.GOOGLE_MAPS_KEY, fetchFn);
  if (r.confronta_partenze) {
    if (await consuma('routes_pro', PARTENZE_SCANSIONE_MIN.length)) {
      const base = r.partenza ? new Date(r.partenza) : adesso();
      risposta.partenze = await scansionaPartenze(base, durataAdesso, durataA);
    } else {
      risposta.avvisi.push('Confronto delle partenze non disponibile oggi.');
    }
  }
  if (r.arrivo_entro) {
    if (await consuma('routes_pro', CHIAMATE_PER_ARRIVO)) {
      risposta.partenza_per_arrivo = conMargine(await partenzaPerArrivo(r.arrivo_entro, durataAdesso, durataA, adesso()), adesso());
    } else {
      risposta.avvisi.push("L'orario di partenza non è calcolabile oggi.");
    }
  }
  return componi();
}
