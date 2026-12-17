import { version } from '../../package.json';
import { cercaGiro } from '../fonti/google-giro';
import type { Ambiente, Fetch } from '../tipi';
import { avvisiGiro } from './avvisi-tappe';
import { attribuzioneAuto, formattaAuto } from './formato';
import { formattaGiro, linkMapsGiro, nomeTappa } from './formato-giro';
import { conMargine } from './margine';
import { componiOrari, offsetRoma } from './orari-giro';
import { conOffset } from './partenze';
import { AVVISO_A_PAGAMENTO } from './tipi';
import type {
  CalcolaGiro, CercaGiro, Consuma, EsitoCalcolo, GiroCalcolato, Leg, OpzioniCalcolo, OrariGiro,
  Ordine, PartenzaPerArrivo, RichiestaAuto, RispostaAuto, TappaRisposta,
} from './tipi';

const USER_AGENT = `orari-mcp/${version} (+https://drivingtech.it)`;
const AL_LIMITE = 'Servizio orari al limite per oggi';
const MINUTO = 60_000;

const conAvvisoPedaggio = (w: string[]) => w.some((a) => /pedagg|toll/i.test(a));
const conAutostrada = (w: string[]) => w.some((a) => /autostrad|highway|motorway/i.test(a));

const sommaGuida = (legs: Leg[]) => legs.reduce((a, l) => a + l.durata_min, 0);
const sommaSoste = (tappe: { sosta_min: number }[]) => tappe.reduce((a, t) => a + t.sosta_min, 0);

function offsetDi(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  return /(Z|[+-]\d{2}:\d{2})$/i.exec(iso)?.[1];
}

export async function cercaGiroAuto(
  r: RichiestaAuto, env: Pick<Ambiente, 'GOOGLE_MAPS_KEY'>, consuma: Consuma, fetchFn: Fetch,
  adesso: () => Date, calcola: CalcolaGiro,
): Promise<RispostaAuto> {
  const tappe = r.tappe ?? [];
  const ordine: Ordine = r.ordine ?? 'fisso';
  const oraAdesso = adesso();
  const adessoMs = oraAdesso.getTime();
  const offset = offsetDi(r.partenza) ?? offsetDi(r.arrivo_entro) ?? offsetRoma(adessoMs);
  const sosteTot = sommaSoste(tappe);
  const conSoste = tappe.filter((t) => t.sosta_min > 0).length;
  const orarioFuturo = r.partenza !== undefined && Date.parse(r.partenza) > adessoMs;

  const risposta: Omit<RispostaAuto, 'testo'> = {
    percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: false,
    orario_futuro: orarioFuturo,
    ...(orarioFuturo ? { partenza_iso: r.partenza } : {}),
    link_maps: linkMapsGiro(r.origine, tappe.map((t) => t.luogo), r.destinazione, r.evita),
    attribuzione: attribuzioneAuto(false),
  };
  const componiAuto = (): RispostaAuto => ({ ...risposta, testo: formattaAuto(risposta) });

  if (!(await consuma('routes_pro', (1 + conSoste) * (r.arrivo_entro ? 2 : 1)))) {
    risposta.avvisi.push(AL_LIMITE);
    return componiAuto();
  }

  const cerca: CercaGiro = (origine, intermedi, destinazione, o) =>
    cercaGiro(origine, intermedi, destinazione, o, env.GOOGLE_MAPS_KEY, fetchFn);

  const esegui = async (partenzaMs: number, ordineFisso?: number[]): Promise<EsitoCalcolo> => {
    const o: OpzioniCalcolo = {
      partenzaMs, adessoMs, offset, evita: r.evita, ordine,
      ...(ordineFisso ? { ordineFisso } : {}),
    };
    const inizio = Date.now();
    const esito = await calcola(r.origine, tappe, r.destinazione, o, cerca);
    // Nei log mai luoghi, coordinate o testi.
    console.log(JSON.stringify({ fonte: 'google-giro', esito: esito.ok ? 'ok' : esito.motivo, ms: Date.now() - inizio }));
    return esito;
  };

  const errore = (esito: Extract<EsitoCalcolo, { ok: false }>): RispostaAuto => {
    if (esito.motivo === 'quota') risposta.avvisi.push(AL_LIMITE);
    if (esito.motivo === 'configurazione') risposta.avvisi.push(`Servizio orari: ${esito.dettaglio}`);
    if (esito.motivo === 'server' || esito.motivo === 'tempo') risposta.avvisi.push('Servizio orari non disponibile');
    return componiAuto();
  };

  let giro: GiroCalcolato;
  let orari: OrariGiro;
  let partenzaPerArrivo: PartenzaPerArrivo | null = null;

  if (r.arrivo_entro) {
    const arrivoMs = Date.parse(r.arrivo_entro);
    const arrivoIso = conOffset(arrivoMs, offset);
    const primo = await esegui(adessoMs);
    if (!primo.ok) return errore(primo);
    const giro1 = primo.giro;
    const guida1 = sommaGuida(giro1.legs);
    const stima = arrivoMs - guida1 * MINUTO - sosteTot * MINUTO;

    if (stima <= adessoMs) {
      giro = giro1;
      partenzaPerArrivo = {
        arrivo_iso: arrivoIso, partenza_iso: conOffset(adessoMs, offset),
        durata_min: guida1, subito: true,
      };
      orari = componiOrari(
        adessoMs, giro.ordine.map((i) => tappe[i]!.sosta_min), giro.legs, offset);
    } else {
      const secondo = await esegui(stima, giro1.ordine);
      if (!secondo.ok) return errore(secondo);
      giro = secondo.giro;
      const guida2 = sommaGuida(giro.legs);
      partenzaPerArrivo = conMargine({
        arrivo_iso: arrivoIso,
        partenza_iso: conOffset(arrivoMs - guida2 * MINUTO - sosteTot * MINUTO, offset),
        durata_min: guida2,
        subito: false,
      }, oraAdesso);
      orari = componiOrari(
        Date.parse(partenzaPerArrivo.partenza_iso),
        giro.ordine.map((i) => tappe[i]!.sosta_min), giro.legs, offset);
    }
  } else {
    const partenzaMs = r.partenza !== undefined && Date.parse(r.partenza) > adessoMs
      ? Date.parse(r.partenza)
      : adessoMs;
    const esito = await esegui(partenzaMs);
    if (!esito.ok) return errore(esito);
    giro = esito.giro;
    orari = componiOrari(
      partenzaMs, giro.ordine.map((i) => tappe[i]!.sosta_min), giro.legs, offset);
  }

  const durataMin = sommaGuida(giro.legs);
  const durataStaticaMin = giro.legs.reduce((a, l) => a + l.durata_statica_min, 0);
  const distanzaKm = Math.round(giro.legs.reduce((a, l) => a + l.distanza_km, 0) * 10) / 10;
  const avvisiGoogle = giro.avvisi_google;

  risposta.percorsi = [{
    durata_min: durataMin,
    durata_statica_min: durataStaticaMin,
    ritardo_min: Math.max(0, durataMin - durataStaticaMin),
    distanza_km: distanzaKm,
    descrizione: giro.descrizione,
    etichette: giro.etichette,
    avvisi_google: avvisiGoogle,
    pedaggio: {
      presente: giro.avvisi_chiamate.some((a) => conAvvisoPedaggio(a) && conAutostrada(a)),
    },
  }];
  risposta.pedaggi_controllati = true;
  risposta.partenze = [];
  risposta.partenza_per_arrivo = partenzaPerArrivo;

  const tappeRisposta: TappaRisposta[] = giro.ordine.map((indice, k) => {
    const tappa = tappe[indice]!;
    const indiceChiesto = indice + 1;
    return {
      nome: nomeTappa(tappa.luogo, indiceChiesto),
      indice_chiesto: indiceChiesto,
      arrivo_iso: orari.arrivi_iso[k]!,
      sosta_min: tappa.sosta_min,
      ripartenza_iso: orari.ripartenze_iso[k]!,
      guida_min: giro.legs[k]!.durata_min,
      distanza_km: giro.legs[k]!.distanza_km,
    };
  });
  risposta.tappe = tappeRisposta;
  risposta.guida_min = orari.guida_min;
  risposta.soste_min = orari.soste_min;
  risposta.arrivo_finale_iso = orari.arrivo_finale_iso;
  if (r.ordine === 'migliore') {
    risposta.ordine_migliore = !giro.ordine.every((v, i) => v === i);
  }

  const fermate = giro.ordine.map((indice, k) => {
    const arrivo = giro.legs[k]?.arrivo;
    return {
      nome: tappeRisposta[k]!.nome,
      luogo: tappe[indice]!.luogo,
      ...(arrivo ? { arrivo } : {}),
    };
  });
  const ultimoLeg = giro.legs[giro.legs.length - 1];
  fermate.push({
    nome: 'la destinazione',
    luogo: r.destinazione,
    ...(ultimoLeg?.arrivo ? { arrivo: ultimoLeg.arrivo } : {}),
  });
  const vicinoA = typeof r.origine === 'string' ? undefined : r.origine;
  const avvisi = await avvisiGiro(fermate, vicinoA, USER_AGENT, fetchFn);
  if (
    giro.avvisi_chiamate.some((a) => conAvvisoPedaggio(a) && !conAutostrada(a))
    && !avvisi.some((a) => a.includes('ZTL'))
  ) {
    avvisi.push(AVVISO_A_PAGAMENTO);
  }
  for (const posizione of giro.ripieghi) {
    const tappa = tappeRisposta[posizione - 1];
    if (tappa) avvisi.push(`Dopo la sosta a ${tappa.nome} il traffico è stimato all'ora di partenza.`);
  }
  risposta.avvisi = avvisi;
  risposta.attribuzione = attribuzioneAuto(avvisi.some((a) => a.includes('ZTL')));
  risposta.link_maps = linkMapsGiro(
    r.origine, giro.ordine.map((i) => tappe[i]!.luogo), r.destinazione, r.evita);

  const nomeDest = typeof r.destinazione === 'string' ? nomeTappa(r.destinazione, 0) : 'la destinazione';
  return { ...risposta, testo: formattaGiro(risposta, nomeDest) };
}
