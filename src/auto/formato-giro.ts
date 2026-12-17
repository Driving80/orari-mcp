import type { Luogo } from '../tipi';
import { durataParlata } from './formato';
import type { Evita, RispostaAuto } from './tipi';

const EVITA_MAPS: Record<Evita, string> = { pedaggi: 'tolls', autostrade: 'highways', traghetti: 'ferries' };

const punto = (l: Luogo): string => (typeof l === 'string' ? encodeURIComponent(l) : `${l.lat},${l.lon}`);

const CONTEGGI = ['Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove'] as const;

function conteggio(n: number): string {
  const parola = CONTEGGI[n - 1];
  if (!parola) return `${n} tappe`;
  return n === 1 ? `${parola} tappa` : `${parola} tappe`;
}

const ora = (iso: string): string => iso.slice(11, 16);

export function nomeTappa(l: Luogo, posizione: number): string {
  if (typeof l !== 'string') return `la tappa ${posizione}`;
  return l.split(',')[0].trim();
}

export function linkMapsGiro(o: Luogo, tappe: Luogo[], d: Luogo, evita: Evita[]): string {
  const waypoints = tappe.map(punto).join('%7C');
  const link = `https://www.google.com/maps/dir/?api=1&origin=${punto(o)}&destination=${punto(d)}&waypoints=${waypoints}&travelmode=driving`;
  return evita.length > 0 ? `${link}&avoid=${evita.map((e) => EVITA_MAPS[e]).join(',')}` : link;
}

export function formattaGiro(r: Omit<RispostaAuto, 'testo'>, destinazione: string): string {
  const righe: string[] = [];
  const tappe = r.tappe ?? [];
  const nomi = tappe.map((t) => t.nome);
  const sosteMin = r.soste_min ?? 0;
  const guidaMin = r.guida_min ?? 0;
  const conSosta = tappe.filter((t) => t.sosta_min > 0).length;
  const soste = sosteMin === 0
    ? ''
    : `, più ${durataParlata(sosteMin)} di ${conSosta > 1 ? 'soste' : 'sosta'}`;
  const a = r.partenza_per_arrivo;

  if (a) {
    const arrivo = ora(a.arrivo_iso);
    righe.push(a.subito
      ? `Per arrivare alle ${arrivo} devi partire subito: in auto ${durataParlata(guidaMin)} col traffico previsto${soste}.`
      : `Per arrivare alle ${arrivo} parti entro le ${ora(a.partenza_iso)}: in auto ${durataParlata(guidaMin)} col traffico previsto${soste}.`);
    if (r.ordine_migliore === true) righe.push(`Ordine migliore: ${nomi.join(', ')}.`);
    else if (r.ordine_migliore === false) righe.push("L'ordine che hai detto è già il migliore.");
  } else {
    const ordine = r.ordine_migliore === true
      ? `, ordine migliore: ${nomi.join(', ')}`
      : r.ordine_migliore === false
        ? ": l'ordine che hai detto è già il migliore"
        : '';
    const inizio = r.orario_futuro && r.partenza_iso
      ? `Partendo alle ${ora(r.partenza_iso)}, in auto`
      : 'In auto';
    righe.push(`${conteggio(tappe.length)}${ordine}. ${inizio} ${durataParlata(guidaMin)} col traffico previsto${soste}.`);
  }

  const fermate = tappe.map((t) => {
    const riparti = t.sosta_min > 0 ? `, riparti alle ${ora(t.ripartenza_iso)}` : '';
    return `${t.nome} alle ${ora(t.arrivo_iso)}${riparti}`;
  });
  if (r.arrivo_finale_iso) fermate.push(`${destinazione} alle ${ora(r.arrivo_finale_iso)}`);
  righe.push(`Arrivi: ${fermate.join('; ')}.`);

  righe.push(...r.avvisi);
  if (r.percorsi[0]?.pedaggio?.presente) righe.push("C'è un pedaggio.");
  righe.push(`Percorso: ${r.link_maps}`, r.attribuzione);
  return righe.join('\n');
}
