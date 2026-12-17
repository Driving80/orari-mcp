import { componiOrari } from './orari-giro';
import { conOffset } from './partenze';
import { dividiInTratti } from './tratti';
import type { Luogo } from '../tipi';
import type { CalcolaGiro, EsitoGiro, Leg, OpzioniGiro } from './tipi';

function permutazioneValida(ordine: number[], n: number): boolean {
  if (ordine.length !== n) return false;
  const visti = new Set<number>();
  for (const i of ordine) {
    if (!Number.isInteger(i) || i < 0 || i >= n || visti.has(i)) return false;
    visti.add(i);
  }
  return true;
}

export const calcolaGiro: CalcolaGiro = async (origine, tappe, destinazione, o, cerca) => {
  const n = tappe.length;
  const tappePasso1 = o.ordineFisso ? o.ordineFisso.map((i) => tappe[i]) : tappe;
  const partenzaFutura = (ms: number): string | undefined => {
    const iso = conOffset(ms, o.offset);
    return Date.parse(iso) > o.adessoMs ? iso : undefined;
  };
  const opzioniPasso1: OpzioniGiro = {
    partenzaIso: partenzaFutura(o.partenzaMs),
    evita: o.evita,
    ottimizza: o.ordine === 'migliore' && !o.ordineFisso,
  };
  const passo1 = await cerca(origine, tappePasso1.map((t) => t.luogo), destinazione, opzioniPasso1);
  if (!passo1.ok) return { ok: false, motivo: passo1.motivo, dettaglio: passo1.dettaglio };

  let ordine: number[];
  if (o.ordineFisso) {
    ordine = o.ordineFisso;
  } else {
    if (!permutazioneValida(passo1.ordine, n)) {
      return { ok: false, motivo: 'server', dettaglio: 'Google Routes: ordine delle tappe non valido' };
    }
    ordine = passo1.ordine;
  }

  const soste = ordine.map((i) => tappe[i].sosta_min);
  const luoghiVisitati: Luogo[] = ordine.map((i) => tappe[i].luogo);
  const tratti = dividiInTratti(soste);
  const orari = componiOrari(o.partenzaMs, soste, passo1.legs, o.offset);

  const legs: Leg[] = [...passo1.legs];
  const ripieghi: number[] = [];
  const avvisi_google = [...new Set(passo1.avvisi_google)];
  const avvisi_chiamate: string[][] = [[...passo1.avvisi_google]];

  const dopoPrimo = tratti.slice(1);
  const esiti = await Promise.all(dopoPrimo.map(async (tratto): Promise<EsitoGiro> => {
    const da = tratto.da;
    const a = tratto.a;
    const fermataDa = luoghiVisitati[da - 1];
    const fermataA = a === n + 1 ? destinazione : luoghiVisitati[a - 1];
    const intermedi = luoghiVisitati.slice(da, a - 1);
    return cerca(fermataDa, intermedi, fermataA, {
      partenzaIso: partenzaFutura(Date.parse(orari.ripartenze_iso[da - 1])),
      evita: o.evita,
      ottimizza: false,
    });
  }));

  for (let k = 0; k < dopoPrimo.length; k++) {
    const { da, a } = dopoPrimo[k];
    const esito = esiti[k];
    if (esito.ok && esito.legs.length === a - da) {
      for (let j = 0; j < esito.legs.length; j++) legs[da + j] = esito.legs[j];
      for (const avviso of esito.avvisi_google) {
        if (!avvisi_google.includes(avviso)) avvisi_google.push(avviso);
      }
      avvisi_chiamate.push([...esito.avvisi_google]);
    } else {
      ripieghi.push(da);
    }
  }

  return {
    ok: true,
    giro: {
      ordine,
      legs,
      ripieghi,
      descrizione: passo1.descrizione,
      etichette: passo1.etichette,
      avvisi_google,
      avvisi_chiamate,
      chiamate: 1 + dopoPrimo.length,
    },
  };
};
