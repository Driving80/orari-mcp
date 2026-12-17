import { linkMaps } from '../formato';
import type { Luogo } from '../tipi';
import { SOGLIA_RISPARMIO_MIN, SOGLIA_RITARDO_MIN } from './tipi';
import type { Evita, Partenza, PercorsoAuto, RispostaAuto } from './tipi';

const EVITA_MAPS: Record<Evita, string> = { pedaggi: 'tolls', autostrade: 'highways', traghetti: 'ferries' };
const FRA: Record<number, string> = { 30: "fra mezz'ora", 60: "fra un'ora", 90: "fra un'ora e mezza", 120: 'fra 2 ore' };

export function durataParlata(min: number): string {
  const minuti = (n: number) => (n === 1 ? '1 minuto' : `${n} minuti`);
  if (min < 60) return minuti(min);
  const ore = Math.floor(min / 60);
  const resto = min % 60;
  const inizio = ore === 1 ? "un'ora" : `${ore} ore`;
  return resto === 0 ? inizio : `${inizio} e ${minuti(resto)}`;
}

export function linkMapsAuto(o: Luogo, d: Luogo, evita: Evita[]): string {
  const link = linkMaps(o, d).replace('travelmode=transit', 'travelmode=driving');
  return evita.length > 0 ? `${link}&avoid=${evita.map((e) => EVITA_MAPS[e]).join(',')}` : link;
}

export function attribuzioneAuto(ztl: boolean): string {
  return ztl ? 'Dati: Google Maps · ZTL: © OpenStreetMap' : 'Dati: Google Maps';
}

// «1 minuto» e «un'ora…» vogliono il verbo al singolare.
const singolare = (min: number) => min === 1 || (min >= 60 && min < 120);
const ciVuole = (min: number) => (singolare(min) ? 'ci vuole' : 'ci vogliono');

function rigaPedaggio({ pedaggio }: PercorsoAuto): string | null {
  if (!pedaggio?.presente) return null;
  const { prezzo } = pedaggio;
  return prezzo
    ? `C'è un pedaggio: circa ${prezzo.importo.toFixed(2).replace('.', ',')} ${prezzo.valuta}.`
    : "C'è un pedaggio.";
}

function rigaAlternativa(p: PercorsoAuto, q: PercorsoAuto): string | null {
  const diff = q.durata_min - p.durata_min;
  const cambiaPedaggio = p.pedaggio !== null && q.pedaggio !== null && p.pedaggio.presente !== q.pedaggio.presente;
  const distanzaDiversa = Math.abs(q.distanza_km - p.distanza_km) >= Math.max(1, 0.1 * p.distanza_km);
  if (!cambiaPedaggio && (diff < 1 || !distanzaDiversa)) return null;
  const strada = q.descrizione ? `Passando da ${q.descrizione}` : "Da un'altra strada";
  const tempo = diff === 0
    ? 'ci vuole lo stesso tempo'
    : `${singolare(Math.abs(diff)) ? 'è' : 'sono'} ${durataParlata(Math.abs(diff))} in ${diff > 0 ? 'più' : 'meno'}`;
  const pedaggio = cambiaPedaggio ? (q.pedaggio?.presente ? ', con pedaggio' : ', senza pedaggio') : '';
  return `${strada} ${tempo}${pedaggio}.`;
}

function rigaPartenze(partenze: Partenza[], p: PercorsoAuto): string {
  const migliore = partenze.reduce((a, b) => (b.risparmio_min > a.risparmio_min ? b : a));
  if (migliore.risparmio_min < SOGLIA_RISPARMIO_MIN) return 'Partire più tardi non fa risparmiare tempo.';
  return `Se parti ${FRA[migliore.tra_min]} ci metti ${durataParlata(migliore.durata_min)} invece di ${durataParlata(p.durata_min)}.`;
}

// Ora HH:MM letta dalla stringa ISO nel suo offset, più i minuti dati (anche oltre la mezzanotte).
function oraPiuMinuti(iso: string, minuti: number): string {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso.slice(11, 16);
  const totale = ((Number(m[1]) * 60 + Number(m[2]) + minuti) % 1440 + 1440) % 1440;
  return `${String(Math.floor(totale / 60)).padStart(2, '0')}:${String(totale % 60).padStart(2, '0')}`;
}

export function formattaAuto(r: Omit<RispostaAuto, 'testo'>): string {
  const righe: string[] = [];
  const [p, q] = r.percorsi;
  if (p) {
    const via = p.descrizione ? ` passando da ${p.descrizione}` : '';
    const a = r.partenza_per_arrivo;
    if (a) {
      const arrivo = a.arrivo_iso.slice(11, 16);
      if (a.subito) {
        righe.push(`Per arrivare alle ${arrivo} devi partire subito: ${ciVuole(a.durata_min)} ${durataParlata(a.durata_min)}${via}, col traffico di ora.`);
        if (p.ritardo_min >= SOGLIA_RITARDO_MIN) righe.push(`Il traffico aggiunge ${durataParlata(p.ritardo_min)}.`);
        righe.push(...r.avvisi);
        const pedaggio = rigaPedaggio(p);
        if (pedaggio) righe.push(pedaggio);
        const alternativa = q ? rigaAlternativa(p, q) : null;
        if (alternativa) righe.push(alternativa);
      } else {
        const traffico = a.durata_di_ora ? 'col traffico di ora' : 'col traffico previsto';
        righe.push(`Per arrivare alle ${arrivo} parti entro le ${a.partenza_iso.slice(11, 16)}: ${traffico} ${ciVuole(a.durata_min)} ${durataParlata(a.durata_min)}${via}.`);
        righe.push(...r.avvisi);
        const pedaggio = rigaPedaggio(p);
        if (pedaggio) righe.push(pedaggio);
      }
    } else if (r.orario_futuro && r.partenza_iso) {
      const partenza = r.partenza_iso.slice(11, 16);
      const arrivo = oraPiuMinuti(r.partenza_iso, p.durata_min);
      righe.push(`Partendo alle ${partenza} ${ciVuole(p.durata_min)} ${durataParlata(p.durata_min)}${via}, col traffico previsto: arrivi verso le ${arrivo}.`);
      if (p.ritardo_min >= SOGLIA_RITARDO_MIN) righe.push(`Il traffico previsto aggiunge ${durataParlata(p.ritardo_min)}.`);
      righe.push(...r.avvisi);
      const pedaggio = rigaPedaggio(p);
      if (pedaggio) righe.push(pedaggio);
      const alternativa = q ? rigaAlternativa(p, q) : null;
      if (alternativa) righe.push(alternativa);
      if (r.partenze.length > 0) righe.push(rigaPartenze(r.partenze, p));
    } else {
      const quando = r.orario_futuro ? 'previsto' : 'col traffico di ora';
      righe.push(`${singolare(p.durata_min) ? 'Ci vuole' : 'Ci vogliono'} ${durataParlata(p.durata_min)}${via}, ${quando}.`);
      if (p.ritardo_min >= SOGLIA_RITARDO_MIN) righe.push(`Il traffico aggiunge ${durataParlata(p.ritardo_min)}.`);
      righe.push(...r.avvisi);
      const pedaggio = rigaPedaggio(p);
      if (pedaggio) righe.push(pedaggio);
      const alternativa = q ? rigaAlternativa(p, q) : null;
      if (alternativa) righe.push(alternativa);
      if (r.partenze.length > 0) righe.push(rigaPartenze(r.partenze, p));
    }
  } else {
    righe.push(...(r.avvisi.length > 0 ? r.avvisi : ['Nessun percorso in auto trovato.']));
  }
  righe.push(`Percorso: ${r.link_maps}`, r.attribuzione);
  return righe.join('\n');
}
